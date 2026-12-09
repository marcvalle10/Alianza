import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

// SDK 54 supplies a writable tar v7 extractor. The patched tar v8 takes an input stream.
const requireFromApp = createRequire(import.meta.url);
const fromExpo = createRequire(requireFromApp.resolve('expo/package.json'));
const cli = path.dirname(fromExpo.resolve('@expo/cli/package.json'));
const target = path.join(cli, 'build', 'src', 'utils', 'npm.js');
const source = fs.readFileSync(target, 'utf8');
const original = /    const transformStream = new \(_stream\(\)\)\.PassThrough\(\);\r?\n    transformStream\.on\('data', \(chunk\)=>\{\r?\n        hash\.update\(chunk\);\r?\n    \}\);\r?\n    await pipeline\(stream, transformStream, \(0, _tar\(\)\.extract\)\(\{/;
const replacement = [
  '    async function* verifiedArchiveInput() {',
  '        for await (const chunk of stream) {',
  '            hash.update(chunk);',
  '            yield chunk;',
  '        }',
  '    }',
  '    await (0, _tar().extract)({',
  '        input: verifiedArchiveInput(),',
].join('\n');
const end = '    }, fileList));';
if (!source.includes('input: verifiedArchiveInput(),')) {
  if (!original.test(source) || !source.includes(end)) {
    throw new Error('Revisa el adaptador de tar para la versión instalada de Expo CLI.');
  }
  const patched = source.replace(original, replacement).replace(end, '    }, fileList);');
  fs.writeFileSync(target, patched);
}

// query-string 7 uses CommonJS. Its updated decoder exports an ES module default.
const queryPath = requireFromApp.resolve('query-string');
const querySource = fs.readFileSync(queryPath,'utf8');
const decoderImport = "require('decode-uri-component')";
const patchedDecoderImport = decoderImport + '.default';
if (!querySource.includes(patchedDecoderImport)) {
  if (!querySource.includes(decoderImport)) {
    throw new Error('Revisa el importador del decodificador para la versión instalada de query-string.');
  }
  fs.writeFileSync(queryPath,querySource.replace(decoderImport,patchedDecoderImport));
}
