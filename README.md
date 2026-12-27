<img width="150" height="150" align="right" style="float: right; margin: 0 10px 0 0;" alt="music_disc" src="public/imgs/logo/logo2.png">

# Music Disc 

<a href="https://github.com/hmes98318/Music-Disc/releases"><img alt="GitHub package.json version" src="https://img.shields.io/github/package-json/v/hmes98318/Music-Disc?style=for-the-badge"></a> 
<a href="https://discord.js.org/"><img src="https://img.shields.io/badge/Discord.JS-v14-blue?style=for-the-badge&logo=DISCORD" /></a> 
<a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.JS-v24-brightgreen?style=for-the-badge&logo=Node.js"></a> 
<a href="https://github.com/hmes98318/Music-Disc/blob/main/LICENSE"><img alt="GitHub" src="https://img.shields.io/github/license/hmes98318/Music-Disc?style=for-the-badge&color=brightgreen"></a>  

A discord music bot, supports **YouTube**, **Spotify**, **SoundCloud**, **Deezer** streams and web dashboard.  
Developed based on [**discord.js v14**](https://discord.js.org/#/), [**LavaShark**](https://lavashark.js.org/), [**Lavalink**](https://github.com/lavalink-devs/Lavalink/).  

### Features
* Stable
* Use Lavalink
* Web dashboard
* Local node
* Docker images

If you need the version of [**discord-player**](https://github.com/Androz2091/discord-player), please refer to this [**branch**](https://github.com/hmes98318/Music-Disc-discord-player).  

If you encounter any issues or would like to contribute to the community, please join our [Discord server](https://discord.gg/7rQEx7SPGr).  




## Deploying with node.js

### Clone the latest version of the repository
```
git clone https://github.com/hmes98318/Music-Disc.git
```
or [**click here**](https://github.com/hmes98318/Music-Disc/releases) to download  


### Install the dependencies
install all the dependencies of the bot and of the web dashboard  
```
npm ci
npm run install:dashboard
```


### Add Lavalink node
At least one Lavalink node is required to operate.  
Edit the [`config.js`](./config.js) file to add the [Lavalink](https://github.com/lavalink-devs/Lavalink) node.  
Only supports Lavalink **v4** nodes, **v4.0.8** or higher is recommended.  
 * Use [public node](https://lavalink-list.darrennathanael.com/)  
 * or [host your own](https://blog.darrennathanael.com/post/how-to-lavalink/)  
 * or enable [local node setup](https://musicdisc.ggwp.tw/docs/Configuration-description#local-lavalink-node), which also needs its settings in `lavalink/application.yml`: copy [the template](deploy/lavalink/application.yml) there  

```bash
mkdir -p lavalink
cp deploy/lavalink/application.yml lavalink/
```


Please refer to this [**documentation**](https://lavashark.js.org/docs/server-config) for detailed information.  

```js
nodeList: [
    {
        "id": "Node 1",
        "hostname": "localhost",
        "port": 2333,
        "password": "youshallnotpass"
    }
]
```


### Configure Bot
Edit the [`.env`](https://github.com/hmes98318/Music-Disc/blob/main/.env.example) file to set the bot token.  
```bash
# Discord Bot Token
BOT_TOKEN = "your_token"
```

Edit [`config.js`](https://github.com/hmes98318/Music-Disc/blob/main/config.js) to configure other parameters of the bot.  

* [**Env & config.js detailed description**](https://musicdisc.ggwp.tw/docs/Configuration-description)


### Running the script 
```
npm run start
```

### Logs
The bot prints its log to the terminal and writes it to `logs/bot-YYYY-MM-DD.jsonl`, one JSON record per line. Earlier days are compressed. `logger` in `config.js` sets the level (`error`, `warn`, `info`, `debug`) and how many days of files are kept.




## Deploying with Docker
**image link** : https://hub.docker.com/r/hmes98318/music-disc  

### Connect to a Lavalink node
The bot runs in a container, where `localhost` means that container. Set `hostname` in `config.js` to an address the container can reach.  

The [Docker Compose file](deploy/compose/compose.yaml) brings its own Lavalink, use the service name as the hostname:

```js
"hostname": "lavalink",
```

A [local node](https://musicdisc.ggwp.tw/docs/Configuration-description#local-lavalink-node) runs inside the bot container, so its `hostname` stays `localhost`. It reads `lavalink/application.yml`, which reaches `yt-cipher` by name, so start that service too.

If you only need a Lavalink node, [`deploy/lavalink`](deploy/lavalink/README.md) is a template for it without the bot.

### Start with Docker Compose
[`deploy/compose`](deploy/compose/README.md) starts the bot together with Lavalink and yt-cipher. Clone the repository and run it in that folder:

```bash
cd deploy/compose
```

1. Put your **token** into the `BOT_TOKEN` variable of `compose.yaml`.
2. Edit `config.js` there and set the `hostname` of the node to `lavalink`. It is a link to the [`config.js`](config.js) of the repository, see the [**Env & config.js detailed description**](https://musicdisc.ggwp.tw/docs/Configuration-description).
3. Start it:

    ```bash
    docker compose up -d
    ```

On Linux, or in a checkout without symbolic links (the usual Git for Windows setup), there is one more step before the first start. See [deploy/compose](deploy/compose/README.md), also for running only a part of it, the ports and the logs.


### Start with Docker
The bot reads these files from the directory you start it in:
* `config.js`: required. Without it, Docker creates a folder with that name and the container cannot start.
* `lavalink/application.yml`: only for a local node, a copy of [`deploy/lavalink/application.yml`](deploy/lavalink/application.yml). The `lavalink` mount hides the folder in the image, so it has to hold this file.

Use the following command to start the container:  
This starts the bot only. Please put your **token** into the `BOT_TOKEN` variable.  
To reach the Lavalink or yt-cipher of the Compose file, start them first (`docker compose up -d` in [`deploy/lavalink`](deploy/lavalink/README.md)) and add `--network lavalink`.
```
docker run -d \
  --name music-disc \
  --restart unless-stopped \
  --stop-timeout 30 \
  -e TZ="Asia/Taipei" \
  -e BOT_TOKEN="your_token" \
  -v $(pwd)/config.js:/bot/config.js \
  -v $(pwd)/logs:/bot/logs \
  -v $(pwd)/lavalink:/bot/lavalink \
  -v $(pwd)/data:/bot/data \
  -p 33333:33333 \
  hmes98318/music-disc:latest
```

## Deploying on Kubernetes
See [deploy/k8s](deploy/k8s/README.md) for the manifest templates of the bot and of Lavalink.

## Development

### Running locally
The files in `deploy/` are tracked by git. While developing, run Lavalink from a copy in `dev/`, which git ignores, so your tokens stay out of commits:

```bash
mkdir -p dev/lavalink
cp deploy/lavalink/compose.yaml deploy/lavalink/application.yml dev/lavalink/
cd dev/lavalink
docker compose up -d
```

On Linux, create the plugin folder first, as [deploy/lavalink](deploy/lavalink/README.md) describes.

The bot itself runs on your machine, not in a container. With your token in `.env`, run it in the root of the repository:

```bash
npm ci
npm run install:dashboard
npm run start
```

### Checks
```
npm run lint
npm run typecheck
npm test
```

### Contributing
If you'd like to contribute to the development of Music Disc, please follow these steps:

1. Fork the repository
2. Create a new branch from the **dev** branch (all development work happens on the dev branch)
3. Make your changes
4. Submit a pull request to the **dev** branch

Please note that the main branch is only updated for releases.

### Translations
Music Disc supports multiple languages. If you want to contribute translations:

1. Read the translation guidelines in [src/locales/README.md](./src/locales/README.md)
2. Follow the IETF language tag format (e.g. `en-US`)
3. Ensure all translation keys from the default `en-US` templates are included
