# Deploying on Kubernetes

| File | Content |
| :--- | :--- |
| [`namespace.yaml`](namespace.yaml) | The namespace `music-disc` of the other manifests |
| [`music-disc.yaml`](music-disc.yaml) | The bot, its volume and the web dashboard Service |
| [`lavalink.yaml`](lavalink.yaml) | Lavalink and yt-cipher, when you have no Lavalink node yet |
| [`config.js`](config.js) | The settings of the bot, a link to the file in the root |
| [`application.yml`](application.yml) | The settings of Lavalink, a link to the file of `deploy/lavalink` |

Run the commands below in this folder, in a clone of the repository.

`config.js` and `application.yml` here are symbolic links to [`config.js`](../../config.js) of the repository and to [`application.yml`](../lavalink/application.yml) of `deploy/lavalink`: editing them edits those files, so each is maintained once. A checkout without symbolic links (the usual Git for Windows setup) has only the path as text in them. Replace them with the files first:

```bash
cp ../../config.js config.js
cp ../lavalink/application.yml application.yml
```

## 1. Prepare `config.js`

Point the node in `nodeList` at Lavalink. With `lavalink.yaml`, use the Service name and the password you give the `lavalink` secret in the next step:

```js
{
    id       : 'Node 1',
    hostname : 'lavalink',
    port     : 2333,
    password : 'youshallnotpass'
}
```

Keep `localNode.enabled` at `false`, and change the dashboard password.

## 2. Create the secrets

Both files can hold credentials, so they go into Secrets instead of the manifests.

```bash
kubectl apply -f namespace.yaml
kubectl -n music-disc create secret generic music-disc --from-file=config.js --from-literal=BOT_TOKEN=your_token
kubectl -n music-disc create secret generic lavalink --from-file=application.yml --from-literal=password=youshallnotpass
```

The last command is only needed for `lavalink.yaml`. Its `password` replaces the one in `application.yml`. See the [Lavalink guide](../lavalink/application.md) for `application.yml`.

## 3. Deploy

```bash
kubectl apply -f lavalink.yaml -f music-disc.yaml
kubectl -n music-disc get pods
kubectl -n music-disc logs -f deployment/music-disc
```

The Lavalink pod is ready once its API answers, which takes longer on the first start because it downloads the plugins. The bot connects to the node again by itself when Lavalink is not ready yet.

## Web dashboard

```bash
kubectl -n music-disc port-forward service/music-disc 33333:33333
```

Then open `http://localhost:33333`. To publish it, put an Ingress with TLS in front of the Service.

## Changing the configuration

The pods do not see a changed Secret until they restart:

```bash
kubectl -n music-disc create secret generic music-disc --from-file=config.js --from-literal=BOT_TOKEN=your_token --dry-run=client -o yaml | kubectl apply -f -
kubectl -n music-disc rollout restart deployment/music-disc
```
