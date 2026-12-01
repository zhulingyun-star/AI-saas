#!/usr/bin/env bash
set -euo pipefail
umask 077
root="$HOME/apps/lightshadow-cloud"
release="$root/releases/react-java-20261125"
backup="$root/shared/backups/react-java-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$release" "$backup" "$root/shared/react-java-data/media"
cp "$HOME/.config/systemd/user/lightshadow-cloud.service" "$backup/lightshadow-cloud.service"
readlink "$root/current" > "$backup/legacy-current.txt"
tar -xzf "$root/incoming/ai-video-react-java-20261125.tar.gz" -C "$release"
# The key stays on the host and never enters the release package.
APP_ROOT="$root" "$root/runtime/node/bin/node" <<'JS'
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const root=process.env.APP_ROOT,p=path.join(root,'shared/java-silvamux.env');
if(!fs.existsSync(p)){
 const key=require(path.join(root,'shared/silvamux.private.cjs')).apiKey;if(!key)throw Error('SilvaMux key missing');
 const auth=fs.readFileSync(path.join(root,'shared/auth.env'),'utf8');
 const old=auth.split(/\r?\n/).find(x=>/^[A-Z_]*ADMIN_PASSWORD=/.test(x))?.split('=').slice(1).join('=')||'';
 const password=old.length>=12?old:crypto.randomBytes(9).toString('base64url');
 fs.writeFileSync(p,[`app.ai.mode=openai`,`app.ai.api-key=${key}`,`app.video.enabled=true`,`app.video.api-key=${key}`,`app.bootstrap.username=admin`,`app.bootstrap.password=${password}`,`spring.datasource.url=jdbc:h2:file:${root}/shared/react-java-data/workbench;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH`,`app.storage=${root}/shared/react-java-data/media`,`app.ffmpeg=${root}/runtime/media/ffmpeg`,`app.ffprobe=${root}/runtime/media/ffprobe`,`server.address=127.0.0.1`,`server.port=58372`,``].join('\n'),{mode:0o600});
}fs.chmodSync(p,0o600);
JS
cat > "$HOME/.config/systemd/user/lightshadow-java.service" <<UNIT
[Unit]
Description=Lightshadow React Java backend
After=network-online.target
[Service]
Type=simple
WorkingDirectory=$release
ExecStart=$root/runtime/java-root/usr/lib/jvm/java-17-openjdk-amd64/bin/java -Xms128m -Xmx512m -Djavax.net.ssl.trustStore=$root/runtime/java-cacerts -jar $release/app.jar --spring.profiles.active=default --spring.config.additional-location=file:$root/shared/java-silvamux.env[.properties]
Restart=on-failure
RestartSec=5
TimeoutStopSec=30
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user enable --now lightshadow-java.service
ready=false
for attempt in $(seq 1 60); do
 if curl -fsS http://127.0.0.1:58372/actuator/health > /dev/null; then ready=true;break;fi
 sleep 1
done
if [ "$ready" != true ]; then echo 'Java backend failed; existing frontend was not changed';exit 1;fi
# Both a stable old release and its H2/media remain available for rollback.
systemctl --user stop lightshadow-cloud.service
cp -a "$root/shared/data" "$backup/legacy-data"
cp "$root/shared/auth.env" "$backup/auth.env"
cat > "$HOME/.config/systemd/user/lightshadow-cloud.service" <<UNIT
[Unit]
Description=Lightshadow React frontend and Java API proxy
After=network-online.target lightshadow-java.service
Wants=lightshadow-java.service
[Service]
Type=simple
WorkingDirectory=$release
Environment=WEB_HOST=0.0.0.0
Environment=WEB_PORT=58271
Environment=JAVA_API_URL=http://127.0.0.1:58372
Environment=WEB_ROOT=$release/web
ExecStart=$root/runtime/node/bin/node $release/react-server.cjs
Restart=on-failure
RestartSec=5
TimeoutStopSec=30
UMask=0077
NoNewPrivileges=true
PrivateTmp=true
[Install]
WantedBy=default.target
UNIT
systemctl --user daemon-reload
systemctl --user start lightshadow-cloud.service
success=false
for attempt in $(seq 1 15); do
 if curl -fsS http://127.0.0.1:58271/actuator/health > /dev/null; then success=true;break;fi
 sleep 1
done
if [ "$success" != true ]; then
 cp "$backup/lightshadow-cloud.service" "$HOME/.config/systemd/user/lightshadow-cloud.service"
 systemctl --user daemon-reload;systemctl --user restart lightshadow-cloud.service
 echo 'Frontend failed; restored legacy service';exit 1
fi
printf 'Published React + Java; backup=%s\n' "$backup"
systemctl --user is-active lightshadow-cloud.service lightshadow-java.service
