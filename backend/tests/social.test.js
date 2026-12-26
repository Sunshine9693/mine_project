const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const sharp = require('sharp');
const { io: connect } = require('socket.io-client');
const { MongoMemoryServer } = require('mongodb-memory-server');
const User = require('../models/User');
const models = require('../models/Social');
const { createSocialRouter } = require('../routes/social');
const { createSocialRealtime } = require('../services/socialRealtime');
const event = (socket, name, predicate = () => true) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => { socket.off(name, listener); reject(new Error(`Missing event ${name}`)); }, 4000);
  const listener = value => { if (!predicate(value)) return; clearTimeout(timeout); socket.off(name, listener); resolve(value); }; socket.on(name, listener);
});

test('private social chat and study rooms enforce identity, membership and durable collaboration', async t => {
  const database = await MongoMemoryServer.create(); await mongoose.connect(database.getUri());
  const users = await User.create(['Alpha','Beta','Outsider'].map(name => ({ name: `QA ${name}`, email: `${name.toLowerCase()}@social.example.com`, firebaseUid: `social-${name}` })));
  const [a,b,c] = users.map(user => String(user._id));
  await Promise.all(Object.values(models).map(Model => Model.init()));
  const app = express(), server = http.createServer(app);
  const realtime = createSocialRealtime(server, { origins: new Set(['http://localhost:5173']), authenticateUser: async token => { const who = typeof token === 'string' && token.startsWith('expires:') ? token.slice(8) : token; if (![a,b,c].includes(who)) throw new Error(); return { id: who, expiresAt: Date.now() + (token.startsWith('expires:') ? 200 : 3600000) }; } });
  app.set('socialRealtime', realtime);
  app.use('/api/social', createSocialRouter({ protect: (req,res,next) => { const token = req.headers.authorization?.replace('Bearer ', ''); if (![a,b,c].includes(token)) return res.status(401).json({}); req.user = { id: token }; next(); } }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = async (who, path, method = 'GET', body) => {
    const response = await fetch(base+'/api/social'+path, { method, headers: { Authorization: `Bearer ${who}`, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: response.headers.get('content-type')?.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()), type: response.headers.get('content-type') };
  };
  const sockets = [];
  const open = async token => { const socket = connect(base, { auth: { token }, transports: ['websocket'], forceNew: true, reconnection: false }); sockets.push(socket); await event(socket, 'connect'); return socket; };
  let sa, sb, sc, dm, first, imageMessage, room;
  try {
    await t.test('requires a valid identity for HTTP and sockets', async () => {
      assert.equal((await request('invalid','/threads')).status,401);
      const bad = connect(base,{auth:{token:'invalid'},transports:['websocket'],forceNew:true,reconnection:false}); sockets.push(bad);
      assert.match((await event(bad,'connect_error')).message,/Sign in/);
      [sa,sb,sc] = await Promise.all([open(a),open(b),open(c)]);
    });
    await t.test('discovers names without email/profile leakage; direct threads are unique', async () => {
      const search = await request(a,'/users?q=Beta'); assert.equal(search.body.users.length,1); assert.equal(search.body.users[0].id,b); assert.deepEqual(Object.keys(search.body.users[0]).sort(),['id','name']);
      assert.equal((await request(a,'/users?q=QA.*')).body.users.length,0);
      assert.equal((await request(a,'/direct','POST',{userId:{$ne:a}})).status,400);
      const [one,two] = await Promise.all([request(a,'/direct','POST',{userId:b}),request(b,'/direct','POST',{userId:a})]);
      assert.equal(one.status,200); assert.equal(one.body.thread.id,two.body.thread.id); dm=one.body.thread.id;
      assert.equal((await request(c,`/threads/${dm}/messages`)).status,404);
    });
    await t.test('rejects unapproved socket origins and disconnects expired sessions', async () => {
      const blocked = connect(base, { auth: { token: a }, extraHeaders: { Origin: 'https://unapproved.example' }, transports: ['websocket'], forceNew: true, reconnection: false }); sockets.push(blocked);
      assert.ok(await event(blocked, 'connect_error'));
      const expiring = await open(`expires:${a}`);
      assert.equal(await event(expiring, 'disconnect'), 'io server disconnect');
      assert.equal(realtime.online(a), true);
    });
    await t.test('delivers once, persists history, rejects outsiders and tracks reads', async () => {
      let leaked=0; sc.on('social:message',()=>leaked++);
      const received=event(sb,'social:message');
      const sent=await request(a,`/threads/${dm}/messages`,'POST',{text:'Hello हिंदी',clientId:'message-0001'}); assert.equal(sent.status,201); first=sent.body.message;
      assert.equal((await received).message.text,'Hello हिंदी');
      const again=await request(a,`/threads/${dm}/messages`,'POST',{text:'Hello हिंदी',clientId:'message-0001'}); assert.equal(again.body.message._id,first._id);
      assert.equal(await models.Message.countDocuments({thread:dm}),1);
      assert.equal((await request(b,`/threads/${dm}/messages`)).body.messages[0].text,'Hello हिंदी');
      assert.equal((await request(c,`/threads/${dm}/messages`,'POST',{text:'Intrude',clientId:'intrude-0001'})).status,404);
      const read=event(sa,'social:read'); assert.equal((await request(b,`/threads/${dm}/read`,'POST',{messageId:first._id})).status,200); assert.equal((await read).userId,b);
      assert.equal((await request(a,'/threads')).body.threads[0].readBy[b],first._id);
      assert.equal((await request(c,`/threads/${dm}/read`,'POST',{messageId:first._id})).status,404);
      assert.equal(leaked,0);
    });
    await t.test('typing and presence are scoped, including multiple tabs', async () => {
      const typing=event(sa,'social:typing'); sb.emit('social:typing',{threadId:dm,active:true}); assert.equal((await typing).userId,b);
      const stopped=event(sa,'social:typing',value=>value.userId===b&&!value.active); sb.emit('social:typing',{threadId:dm,active:false}); assert.equal((await stopped).active,false);
      sb.emit('social:typing',null); sb.emit('social:typing',{threadId:{$ne:dm},active:true});
      const resumed=event(sa,'social:typing',value=>value.userId===b&&value.active); sb.emit('social:typing',{threadId:dm,active:true}); assert.equal((await resumed).active,true);
      const second=await open(a); sa.disconnect(); assert.equal(realtime.online(a),true);
      const offline=event(sb,'social:presence',value=>value.userId===a&&!value.online); second.disconnect(); assert.deepEqual(await offline,{userId:a,online:false});
      const online=event(sb,'social:presence',value=>value.userId===a&&value.online); sa=await open(a); assert.deepEqual(await online,{userId:a,online:true});
    });
    await t.test('private images are decoded, sanitized and protected by membership', async () => {
      const bytes=await sharp({create:{width:12,height:12,channels:3,background:'#a46ee8'}}).png().toBuffer();
      const sent=await request(a,`/threads/${dm}/messages`,'POST',{text:'Image',image:'data:image/png;base64,'+bytes.toString('base64'),clientId:'image-0001'}); assert.equal(sent.status,201); imageMessage=sent.body.message;
      assert.equal((await request(b,`/images/${imageMessage.image.id}`)).type,'image/jpeg');
      assert.equal((await request(c,`/images/${imageMessage.image.id}`)).status,404);
      const repeated = await Promise.all([1,2].map(()=>request(a,`/threads/${dm}/messages`,'POST',{text:'Concurrent image',image:'data:image/png;base64,'+bytes.toString('base64'),clientId:'image-concurrent-0001'})));
      assert.equal(repeated[0].body.message._id, repeated[1].body.message._id);
      assert.equal(await models.Image.countDocuments({thread:dm}), 2);
      assert.equal((await request(a,`/threads/${dm}/messages`,'POST',{text:'bad',image:'data:image/svg+xml;base64,PHN2Zz4=',clientId:'badimage-0001'})).status,400);
      assert.equal((await request(a,`/threads/${dm}/messages`,'POST',{text:'bad',image:'data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,0,0]).toString('base64'),clientId:'badimage-0002'})).status,400);
    });
    await t.test('blocking stops messages in both directions; unblocking restores sending', async () => {
      assert.equal((await request(a,'/blocks','POST',{userId:b,blocked:true})).status,200);
      assert.equal((await request(b,`/threads/${dm}/messages`,'POST',{text:'blocked',clientId:'blocked-0001'})).status,403);
      assert.equal((await request(a,`/threads/${dm}/messages`,'POST',{text:'blocked',clientId:'blocked-0002'})).status,403);
      assert.equal((await request(a,'/blocks','POST',{userId:b,blocked:false})).status,200);
    });
    await t.test('room access requires an invitation accepted by the intended user', async () => {
      const created=await request(a,'/rooms','POST',{title:'QA Study'}); assert.equal(created.status,201); room=created.body.thread.id;
      assert.equal((await request(b,`/threads/${room}/study`)).status,404);
      const notice=event(sb,'social:invite'); assert.equal((await request(a,`/threads/${room}/invites`,'POST',{userId:b})).status,201); await notice;
      const invite=(await request(b,'/invites')).body.invites[0]; assert.equal(invite.title,'QA Study');
      assert.equal((await request(c,`/invites/${invite.id}/respond`,'POST',{accept:true})).status,404);
      assert.equal((await request(b,`/invites/${invite.id}/respond`,'POST',{accept:true})).status,200);
      assert.equal((await request(b,`/threads/${room}/study`)).status,200);
      assert.equal((await request(b,`/threads/${room}/invites`,'POST',{userId:c})).status,403);
    });
    await t.test('simultaneous room creation and an acknowledged-response retry reuse one room', async () => {
      const payload={title:'QA retry room',clientId:'room-retry-0001'};
      const [first,repeated]=await Promise.all([request(a,'/rooms','POST',payload),request(a,'/rooms','POST',payload)]);
      assert.equal(first.status,201); assert.equal(repeated.status,201);
      assert.equal(first.body.thread.id,repeated.body.thread.id);
      const retry=await request(a,'/rooms','POST',payload);
      assert.equal(retry.body.thread.id,first.body.thread.id);
      assert.equal(await models.Thread.countDocuments({title:payload.title,owner:a}),1);
      const other=await request(b,'/rooms','POST',payload);
      assert.notEqual(other.body.thread.id,first.body.thread.id);
      assert.equal((await request(a,'/rooms','POST',{title:'Bad key',clientId:{$ne:'valid'}})).status,400);
    });
    await t.test('shared notes reject stale edits and shared tasks sync across members', async () => {
      const created=await request(b,`/threads/${room}/notes`,'POST',{title:'Shared plan',text:'Chapter one'}); assert.equal(created.status,201);
      const note=created.body.note;
      assert.equal((await request(a,`/threads/${room}/notes/${note._id}`,'PUT',{title:'Shared plan',text:'Latest edit',version:0})).body.note.version,1);
      assert.equal((await request(b,`/threads/${room}/notes/${note._id}`,'PUT',{title:'Stale',text:'Overwrite',version:0})).status,409);
      const task=(await request(b,`/threads/${room}/tasks`,'POST',{title:'Read chapter'})).body.task;
      assert.equal((await request(a,`/threads/${room}/tasks/${task._id}`,'PATCH',{done:true})).body.task.done,true);
      const state=(await request(b,`/threads/${room}/study`)).body; assert.equal(state.notes[0].text,'Latest edit'); assert.equal(state.tasks[0].done,true);
      assert.equal((await request(c,`/threads/${room}/notes`,'POST',{title:'Intruder',text:'No'})).status,404);
    });
    await t.test('shared sessions have one host, a persisted deadline and join controls', async () => {
      assert.equal((await request(a,`/threads/${room}/session`,'POST',{action:'start',minutes:5})).status,200);
      assert.equal((await request(b,`/threads/${room}/session`,'POST',{action:'start',minutes:25})).status,409);
      assert.equal((await request(b,`/threads/${room}/session`,'POST',{action:'join'})).status,200);
      const state=(await request(b,`/threads/${room}/study`)).body; assert.equal(state.session.participants.length,2); assert.ok(new Date(state.session.endsAt)>new Date());
      assert.equal((await request(b,`/threads/${room}/session`,'POST',{action:'end'})).status,403);
      assert.equal((await request(a,`/threads/${room}/session`,'POST',{action:'end'})).status,200);
    });
    await t.test('history cursors are scoped and cannot roll a read receipt backwards', async () => {
      await models.Message.insertMany(Array.from({length:45},(_,i)=>({thread:dm,sender:a,text:`History ${i}`,clientId:`history-${String(i).padStart(5,'0')}`})));
      const page=(await request(b,`/threads/${dm}/messages`)).body; assert.equal(page.messages.length,40); assert.equal(page.hasMore,true);
      const older=(await request(b,`/threads/${dm}/messages?before=${page.messages[0]._id}`)).body; assert.ok(older.messages.length>0); assert.equal(older.hasMore,false);
      const latest=page.messages.at(-1)._id; await request(b,`/threads/${dm}/read`,'POST',{messageId:latest}); await request(b,`/threads/${dm}/read`,'POST',{messageId:first._id});
      assert.equal((await models.Thread.findById(dm)).readBy.get(b).toString(),latest);
    });
    await t.test('removal revokes access and deleting a room cleans its study content', async () => {
      const removed=event(sb,'social:removed'); assert.equal((await request(a,`/threads/${room}/members/${b}`,'DELETE')).status,200); await removed;
      assert.equal((await request(b,`/threads/${room}/study`)).status,404);
      assert.equal((await request(b,`/threads/${room}/messages`,'POST',{text:'after removal',clientId:'after-removal'})).status,404);
      assert.equal((await request(b,`/threads/${room}`,'DELETE')).status,404);
      assert.equal((await request(a,`/threads/${room}`,'DELETE')).status,200);
      assert.equal(await models.SharedNote.countDocuments({thread:room}),0); assert.equal(await models.SharedTask.countDocuments({thread:room}),0);
    });
  } finally { sockets.forEach(socket=>socket.disconnect()); await realtime.close(); await mongoose.disconnect(); await database.stop(); }
});
