import { readFileSync, writeFileSync } from 'node:fs';

const gradlePath = 'android/app/build.gradle';
let gradle = readFileSync(gradlePath, 'utf8');

if (!gradle.includes('MODO_TORNEO_STORE_FILE')) {
  const releaseSigning = [
    '',
    '        release {',
    "            storeFile file(project.property('MODO_TORNEO_STORE_FILE'))",
    "            storePassword project.property('MODO_TORNEO_STORE_PASSWORD')",
    "            keyAlias project.property('MODO_TORNEO_KEY_ALIAS')",
    "            keyPassword project.property('MODO_TORNEO_KEY_PASSWORD')",
    '        }',
  ].join('\n');

  gradle = gradle.replace(/signingConfigs\s*\{/, `signingConfigs {${releaseSigning}`);
  gradle = gradle.replace(
    /(release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
    '$1signingConfig signingConfigs.release',
  );
  writeFileSync(gradlePath, gradle, 'utf8');
}
