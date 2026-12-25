// node package.mjs [darwin-arm64 darwin-x64 win32-x64]
import { packager } from '@electron/packager';
import fs from 'fs';
const targets = process.argv.slice(2);
const ext = ['md', 'markdown', 'mdown', 'mkd', 'mdx'];
for (const t of targets) {
  const [platform, arch] = t.split('-');
  await packager({
    dir: '.', out: 'dist', overwrite: true, platform, arch, name: 'Foolscap', executableName: 'Foolscap', icon: 'build/icon', asar: true, prune: false,
    appBundleId: 'io.github.kardioversion1.foolscap', appCategoryType: 'public.app-category.productivity', darwinDarkModeSupport: true,
    win32metadata: { CompanyName: 'kardioversion1', FileDescription: 'Foolscap', ProductName: 'Foolscap' },
    ignore: p => p !== '' && !/^\/(app|src|package\.json|LICENSE|LICENSES\.txt)(\/|$)/.test(p) || /^\/src\/(?!main\.js|preload\.js)./.test(p),
    extendInfo: {
      CFBundleDocumentTypes: [{ CFBundleTypeName: 'Markdown document', CFBundleTypeRole: 'Editor', LSHandlerRank: 'Alternate', LSItemContentTypes: ['net.daringfireball.markdown'], CFBundleTypeExtensions: ext }, { CFBundleTypeName: 'Plain text', CFBundleTypeRole: 'Editor', LSHandlerRank: 'None', LSItemContentTypes: ['public.plain-text'] }],
      UTImportedTypeDeclarations: [{ UTTypeIdentifier: 'net.daringfireball.markdown', UTTypeDescription: 'Markdown document', UTTypeConformsTo: ['public.plain-text'], UTTypeTagSpecification: { 'public.filename-extension': ext } }]
    }
  });
  if (platform === 'win32') {
    const dir = `dist/Foolscap-${t}/locales`;
    for (const f of fs.readdirSync(dir)) if (f !== 'en-US.pak') fs.unlinkSync(`${dir}/${f}`);
  }
}
