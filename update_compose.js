import fs from 'fs';
const filePath = 'C:/docker_volumes/docker-compose.yml';
let content = fs.readFileSync(filePath, 'utf8');

const target = 'CORS_ORIGIN: "http://localhost:3000,http://127.0.0.1:3000,https://camera.aristides.id"';
const replacement = 'CORS_ORIGIN: "http://localhost:3000,http://127.0.0.1:3000,https://camera.aristides.id,https://api-camera.aristides.id"';

if (content.includes(target)) {
  content = content.replace(target, replacement);
  fs.writeFileSync(filePath, content, 'utf8');
  console.log('SUCCESSFULLY UPDATED docker-compose.yml');
} else {
  console.log('Target string not found, checking alternative...');
  content.split('\n').forEach((line, idx) => {
    if (line.includes('CORS_ORIGIN')) {
      console.log(`Line ${idx + 1}: ${line}`);
    }
  });
}

