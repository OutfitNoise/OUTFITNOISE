# Reverse proxy

With Docker Compose, the app listens only on `127.0.0.1:3000`. A reverse proxy on the same server adds HTTPS. Coolify brings its own proxy, there you only assign a domain.

## Rules

| Rule | Why |
| --- | --- |
| `BETTER_AUTH_URL` is exactly the address in the browser, with `https://`, without a path | Links, cookies and the check of the origin use it |
| Use an own domain or subdomain | The app does not run below a path such as `/outfitnoise` |
| Wait at least 180 seconds for an answer | An online search or a background removal can take this long |
| Do not collect answers before you pass them on (`proxy_buffering`) | Looks of the AI arrive one by one. nginx follows the header `X-Accel-Buffering` of the app by itself |
| Allow uploads of at least 10 MB | A photo may have 8 MB |
| Set `X-Forwarded-For` to the address of the visitor, and do not take over a value that the visitor sends | The limits for sign-in and registration count each address separately |
| Publish only the app | The database never needs a port on the host |

## Caddy

Caddy gets the certificate itself. File `/etc/caddy/Caddyfile`, replace the domain:

```text
clothes.example.org {
	reverse_proxy 127.0.0.1:3000 {
		transport http {
			response_header_timeout 180s
		}
	}
}
```

## nginx

Replace the domain and the paths of the certificate:

```nginx
server {
    listen 443 ssl;
    server_name clothes.example.org;
    ssl_certificate     /etc/letsencrypt/live/clothes.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/clothes.example.org/privkey.pem;

    client_max_body_size 10m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_read_timeout 180s;
    }
}
```

## Traefik

If Traefik runs as a container, put `garderobe` into the network of Traefik and add labels to the service in your own `compose.override.yaml`. Then no port on the host is needed.

```yaml
services:
  garderobe:
    networks: [default, proxy]
    labels:
      - traefik.enable=true
      - traefik.docker.network=proxy
      - traefik.http.routers.outfitnoise.rule=Host(`clothes.example.org`)
      - traefik.http.routers.outfitnoise.entrypoints=websecure
      - traefik.http.routers.outfitnoise.tls.certresolver=letsencrypt
      - traefik.http.services.outfitnoise.loadbalancer.server.port=3000
networks:
  proxy:
    external: true
```

The names `proxy`, `websecure` and `letsencrypt` depend on your Traefik.

These three examples are not part of the automatic tests. The operator of the project runs OUTFITNOISE behind the proxy of Coolify.

## Home network without a proxy

In `.env`, replace the address with that of your server:

```text
GARDEROBE_BIND=0.0.0.0
BETTER_AUTH_URL=http://192.168.1.20:3000
```

The connection is not encrypted then: passwords can be read in the network. Camera and installation as an app do not work in many browsers. Do not open this port to the internet.
