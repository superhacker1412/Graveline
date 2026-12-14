# Graveline · Morax Hub

Explore three forest roads in an Escalade. Drive in both directions, take a dirt track, or step out on foot.

## Source release

Browse the [gameplay source](src/) starting at [game.js](src/game.js). Download/extract [Graveline-source.zip](Graveline-source.zip) for the full project tree, including the browser dependencies and platform sources. The main gameplay modules are physics.js, route.js, terrain.js, walk.js.

The code ships with its browser dependencies and asset credits. The 3D models, textures, maps, audio and font binaries are separate. This is a source release for developers. Full visual playback requires a matching, licensed asset set.

## Try the code

1. Open a terminal in the extracted game folder. Run "node qa/physics-test.mjs" with Node.js 24 to exercise a gameplay system without downloading the art.
2. Use "ASSETS.csv" to restore your matching art files at their listed relative paths. The player vehicle is "assets/car/escalade.glb". The manifest records filenames, byte sizes and SHA-256 digests. Some models need specific object names and preprocessing. Refer to "CREDITS.md" for attribution and original asset references.
3. Run "python verify_assets.py" to report missing or modified desktop assets. Python 3.10 or later is recommended.
4. Run "python -m http.server 8000 --bind 127.0.0.1" and visit http://127.0.0.1:8000/ in a WebGL 2 browser. Use W, A, S and D for driving. See "WINDOWS-RU.md" for the full controls and original packaged-build notes.

## Platform sources

The optional Windows host is in "tools/Launcher.cs". Supply the WebView2 SDK libraries and loader in the paths declared by "tools/build.ps1", then build on Windows x64. The game archive excludes compiled launchers, DLLs, caches and personal data.

The Android variant lives in "AndroidGames/Graveline". Restore the mobile assets separately and check them with "python verify_assets.py --android". The Windows toolchain bootstrap is "Slipstream/android/tooling/setup.ps1". Run "pwsh -File AndroidGames/build.ps1 -Game Graveline" on Windows using your own local signing setup. No keys are supplied.

## Credits

The game is by Morax Hub. Preserve the original third-party licenses and attribution. See "CREDITS.md", "vendor/package/LICENSE", the font notice and the platform notices inside the source tree. No additional rights to third-party art are granted here.
