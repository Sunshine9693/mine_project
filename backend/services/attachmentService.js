const { fork } = require('node:child_process');
const path = require('node:path');
const mongoose = require('mongoose');
const Attachment = require('../models/Attachment');
const invalid = (message, status = 400) => Object.assign(new Error(message), { status });
const MAX_FILE_BYTES = 3 * 1024 * 1024;
let parsingPdf = false;

const parsePdf = (buffer) => new Promise((resolve, reject) => {
  if (parsingPdf) { reject(invalid('Another PDF is being processed. Please try again shortly.', 503)); return; }
  parsingPdf = true;
  let done = false;
  let worker;
  try { worker = fork(path.join(__dirname, 'pdfWorker.js'), [], { execArgv: ['--max-old-space-size=128'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }); }
  catch { parsingPdf = false; reject(invalid('PDF processing could not start. Please try again.')); return; }
  const timer = setTimeout(() => finish('PDF processing timed out. Try a smaller file.'), 15000);
  const finish = (error, pages) => { if (done) return; done = true; parsingPdf = false; clearTimeout(timer); worker.kill(); error ? reject(invalid(error)) : resolve(pages); };
  worker.once('message', (result) => finish(result.error, result.pages));
  worker.once('error', () => finish('This PDF could not be read. Try an unencrypted text PDF.'));
  worker.once('exit', () => finish('PDF processing was interrupted. Try a smaller file.'));
  worker.send(buffer.toString('base64'));
});

const decodeUpload = (body) => {
  if (!body || typeof body !== 'object') throw invalid('Choose a supported file.');
  const name = String(body.name || '').replace(/[\x00-\x1f/\\]/g, '_').slice(0, 160);
  const match = typeof body.dataUrl === 'string' && body.dataUrl.match(/^data:([\w.+/-]+);base64,([A-Za-z0-9+/]*={0,2})$/);
  if (!name || !match) throw invalid('Choose a supported file.');
  const bytes = Buffer.from(match[2], 'base64');
  if (!bytes.length || bytes.length > MAX_FILE_BYTES) throw invalid('Files must be between 1 byte and 3 MB.', 413);
  if (bytes.toString('base64') !== match[2]) throw invalid('Invalid file encoding.');
  let mime;
  if (bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) mime = 'image/png';
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mime = 'image/jpeg';
  else if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') mime = 'image/webp';
  else if (bytes.subarray(0, 5).toString() === '%PDF-') mime = 'application/pdf';
  else if (/\.(txt|md|csv|json|js|jsx|ts|tsx|py|html|css|log|java|c|cpp|sql)$/i.test(name) && !bytes.includes(0)) mime = 'text/plain';
  else throw invalid('Supported files: PNG, JPG, WebP, text PDF, TXT, Markdown, CSV, JSON and code files.');
  return { name, mime, bytes, kind: mime.startsWith('image/') ? 'image' : 'document' };
};

const upload = async (userId, body) => {
  const file = decodeUpload(body);
  if (await Attachment.countDocuments({ userId }) >= 50) throw invalid('Your file limit is 50. Delete unused files before uploading more.', 413);
  let pages = [];
  if (file.mime === 'application/pdf') pages = await parsePdf(file.bytes);
  else if (file.kind === 'document') {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes);
    if (!text.trim()) throw invalid('This text document is empty.');
    if (text.length > 250000) throw invalid('Text files must contain at most 250,000 characters.');
    pages = [{ number: 1, text }];
  }
  const item = await Attachment.create({ userId, name: file.name, mime: file.mime, size: file.bytes.length, kind: file.kind, data: file.bytes, pages });
  return metadata(item);
};
const metadata = (item) => ({ id: String(item._id), name: item.name, kind: item.kind, mime: item.mime, size: item.size, pages: item.pages?.length || 0 });
const ownedFiles = async (userId, ids, conversationId) => {
  if (!Array.isArray(ids) || ids.length > 8 || ids.some((id) => !mongoose.isValidObjectId(id))) throw invalid('Choose at most eight files in one conversation.');
  const unique = [...new Set(ids.map(String))];
  const files = await Attachment.find({ _id: { $in: unique }, userId }).select('+data');
  if (files.length !== unique.length) throw invalid('One or more files are unavailable.', 404);
  if (files.some((file) => file.conversationId && String(file.conversationId) !== String(conversationId))) throw invalid('Files belong to a different conversation. Upload them here again.');
  return files;
};
const contextParts = (files, query) => {
  const terms = new Set(String(query).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  const images = files.filter((file) => file.kind === 'image').slice(-3).map((file) => ({ type: 'image_url', image_url: { url: `data:${file.mime};base64,${file.data.toString('base64')}` } }));
  const chunks = files.filter((file) => file.kind === 'document').flatMap((file) => file.pages.flatMap((page) => {
    const result = [];
    for (let start = 0; start < page.text.length; start += 3000) {
      const text = page.text.slice(start, start + 3300);
      const score = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).reduce((n, term) => n + (terms.has(term) ? 1 : 0), 0);
      result.push({ file: file.name, page: page.number, text, score });
    }
    return result;
  })).sort((a,b) => b.score - a.score).slice(0, 6);
  return { images, text: chunks.map((chunk) => `[File: ${chunk.file}, page ${chunk.page}]\n${chunk.text}`).join('\n\n') };
};
module.exports = { upload, decodeUpload, metadata, ownedFiles, contextParts, MAX_FILE_BYTES };
