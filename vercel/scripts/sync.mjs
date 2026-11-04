import {copyFile, cp} from 'node:fs/promises';
for (const file of ['page.tsx','ui.tsx','globals.css','layout.tsx','check-wizard.tsx','workspaces.tsx','pilot-workspace.tsx','pilot-student.tsx'])
  await copyFile(new URL('../../app/'+file, import.meta.url), new URL('../app/'+file, import.meta.url));
await cp(new URL('../../public', import.meta.url), new URL('../public', import.meta.url), {recursive:true});
