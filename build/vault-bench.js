const http = require('http');
const fs = require('fs');

const output = process.argv[2];

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'POST') {
    res.end('{"run":true}');
    return;
  }
  let body = '';
  req.on('data', (chunk) => body += chunk);
  req.on('end', () => {
    console.log(body);
    if (output) {
      fs.appendFileSync(output, body + '\n');
    }
    res.end('ok');
  });
}).listen(47811, '127.0.0.1', () => console.log('waiting for the dev app to reload the vault canvas...'));
