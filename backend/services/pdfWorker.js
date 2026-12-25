process.once('message', async (encoded) => {
 try {
  const { PDFParse } = require('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(Buffer.from(encoded, 'base64')), isEvalSupported: false });
  let pages;
  try {
    const info = await parser.getInfo();
    if (info.total > 60) throw new Error('Please upload a PDF with at most 60 pages.');
    const result = await parser.getText();
    if (result.text.length > 250000) throw new Error('This PDF contains too much text. Please split it into smaller files.');
    pages = result.pages.map((page) => ({ number: page.num, text: page.text }));
    if (!pages.some((page) => page.text.trim())) throw new Error('This PDF has no readable text. Upload page screenshots for scanned documents.');
  } finally { await parser.destroy(); }
  process.send({ pages });
 } catch (error) { process.send({ error: error.message }); }
});
