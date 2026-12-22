import {copyFile, cp, mkdir} from 'node:fs/promises';
for (const file of ['evidence-walkthrough.tsx','page.tsx','ui.tsx','globals.css','layout.tsx','check-wizard.tsx','workspaces.tsx','pilot-workspace.tsx','pilot-student.tsx','guardian-dashboard.tsx'])
  await copyFile(new URL('../../app/'+file, import.meta.url), new URL('../app/'+file, import.meta.url));
await cp(new URL('../../public', import.meta.url), new URL('../public', import.meta.url), {recursive:true});

await mkdir(new URL('../tests/fixtures', import.meta.url), {recursive:true});
await copyFile(new URL('../../tests/fixtures/generic-subjects.mjs', import.meta.url), new URL('../tests/fixtures/generic-subjects.mjs', import.meta.url));
