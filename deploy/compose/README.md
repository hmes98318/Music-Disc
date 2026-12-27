# Deploying with Docker Compose

[`compose.yaml`](compose.yaml) runs three containers in the `lavalink` network:

| Service | Container | Published port |
| :--- | :--- | :--- |
| `music-disc` | The bot and its web dashboard | `33333` |
| `lavalink` | The Lavalink node | `2333` |
| `yt-cipher` | Deciphers the signatures of YouTube playback URLs | `8001` |

Run the commands below in this folder, in a clone of the repository.

`config.js` and `lavalink/application.yml` here are symbolic links to [`config.js`](../../config.js) of the repository and to [`application.yml`](../lavalink/application.yml) of `deploy/lavalink`: editing them edits those files, so each is maintained once. A checkout without symbolic links (the usual Git for Windows setup) has only the path as text in them. Replace them with the files first:

```bash
cp ../../config.js config.js
cp ../lavalink/application.yml lavalink/application.yml
```

## 1. Prepare

`data/` (the database), `logs/` and `lavalink/plugins/` appear in this folder, git ignores them.

1. Put your token into `BOT_TOKEN` in `compose.yaml`.
2. Edit `config.js` and point the node in `nodeList` at the `lavalink` service:

    ```js
    {
        id       : 'Node 1',
        hostname : 'lavalink',
        port     : 2333,
        password : 'youshallnotpass'
    }
    ```

    The password is `LAVALINK_SERVER_PASSWORD` of the `lavalink` service.
3. Set up `lavalink/application.yml`, see the [Lavalink guide](../lavalink/application.md).
4. On Linux, create the plugin folder and give it to the Lavalink user (uid `322`) before the first start. Otherwise Docker creates it as `root`, Lavalink cannot save its plugins there, and it starts without the YouTube plugin.

    ```bash
    mkdir -p lavalink/plugins
    sudo chown -R 322:322 lavalink/plugins
    ```

## 2. Start

```bash
docker compose pull
docker compose up -d
docker compose ps
```

The bot starts once `lavalink` is `healthy`, which means its API answers. The first start takes longer because Lavalink downloads its plugins. A Lavalink that stops answering later turns `unhealthy`; Docker does not restart it by itself.

```bash
docker compose logs -f music-disc
```

```bash
docker compose logs -f lavalink
```

## Running only a part

For Lavalink and yt-cipher without the bot, use [deploy/lavalink](../lavalink/README.md).

| You want | Command |
| :--- | :--- |
| The bot only, with a Lavalink node of your own | `docker compose up -d --no-deps music-disc` |
| The bot with a [local node](https://musicdisc.ggwp.tw/docs/Configuration-description#local-lavalink-node) | `docker compose up -d yt-cipher`, then `docker compose up -d --no-deps music-disc` |

A local node runs inside the bot container, so its `hostname` stays `localhost`.

## Changing the ports

Change only the value on the left of `"<host port>:<container port>"` when a port of the host is taken:

```yaml
services:
  yt-cipher:
    ports:
      - "18001:8001"

  lavalink:
    ports:
      - "18333:2333"
```

The containers still reach each other on `8001` and `2333`.

## Lavalink log says `Permission denied`

When the log shows `Permission denied` for a file in `./plugins/`, run the `chown` command of step 1, then restart Lavalink:

```bash
docker compose restart lavalink
```
