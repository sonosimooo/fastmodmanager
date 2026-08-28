# MC Modpack Manager (Linux)

Minimal Electron app to create custom Minecraft modpacks and install selected mods into a configured `mods` folder. Uses Modrinth API to search and download mod files.

Setup

1. Install dependencies:

```bash
cd /home/simo/Scrivania/ModsPacks
npm install
```

2. Start the app:

```bash
npm start
```

Usage

- Click "Configura cartella mods" to choose your Minecraft `mods` folder (or set it later in `config.json`).
- Search for mods with the search box (Modrinth).
- Add mods to the modpack and click "Installa modpack nella cartella mods" to replace the contents of the configured `mods` folder with the selected mods.

Notes

- This is a minimal prototype. It removes all existing files in the `mods` folder before installing selected mods.
- Mod selection picks the first version returned by the Modrinth versions endpoint — you may want to refine the loader/game version selection.
