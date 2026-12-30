// Runs when a Mac app is put together on Linux. A Mac calls an app "damaged" unless its seal matches what's inside, and packing breaks Electron's own seal.
// This seals it again. It isn't signed by anyone, so a Mac still warns about it.
exports.default = ({ electronPlatformName, appOutDir, packager }) => {
  if (electronPlatformName === 'darwin' && process.platform === 'linux') require('node:child_process').execFileSync('rcodesign', ['sign', `${appOutDir}/${packager.appInfo.productFilename}.app`], { stdio: ['ignore', 'ignore', 'inherit'] })
}
