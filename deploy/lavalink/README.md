# Lavalink with Docker Compose

[`compose.yaml`](compose.yaml) runs a Lavalink node without the bot, in the `lavalink` network:

| Service | Container | Published port |
| :--- | :--- | :--- |
| `lavalink` | The Lavalink node | `2333` |
| `yt-cipher` | Deciphers the signatures of YouTube playback URLs | `8001` |

To run the bot together with them, use [deploy/compose](../compose/README.md) instead. Both use the same container names, ports and network, so only one of the two can run.

Run the commands below in this folder.

## 1. Prepare

Set up [`application.yml`](application.yml), see the [Lavalink guide](application.md).

On Linux, create the plugin folder and give it to the Lavalink user (uid `322`) before the first start. Otherwise Docker creates it as `root`, Lavalink cannot save its plugins there, and it starts without the YouTube plugin.

```bash
mkdir -p plugins
sudo chown -R 322:322 plugins
```

## 2. Start

```bash
docker compose pull
docker compose up -d
docker compose ps
```

`lavalink` is `healthy` once its API answers. The first start takes longer because Lavalink downloads its plugins. A Lavalink that stops answering later turns `unhealthy`; Docker does not restart it by itself.

```bash
docker compose logs -f lavalink
```

```bash
docker compose logs -f yt-cipher
```

## Connecting the bot

Set the node in `nodeList` of `config.js`, with `LAVALINK_SERVER_PASSWORD` of the `lavalink` service as the password:

```js
{
    id       : 'Node 1',
    hostname : 'localhost',
    port     : 2333,
    password : 'youshallnotpass'
}
```

`localhost` is for a bot that runs on the host. A bot in a container joins the `lavalink` network (`--network lavalink` with `docker run`) and uses `lavalink` as the hostname.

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
