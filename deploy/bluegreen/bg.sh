#!/usr/bin/env bash
# 光影云蓝绿热更新。放在服务器 ~/apps/lightshadow-cloud/bluegreen/bg.sh
#
#   bg.sh status                 看两个槽各跑哪个版本、谁在线、谁在收尾
#   bg.sh deploy <版本目录>       把新版本装到空闲槽并切过去（版本目录：releases/ 下的名字或绝对路径）
#   bg.sh rollback               切回上一个槽里的版本（同样走热更新流程）
#
# 不打断任务的做法：
#   1. 旧槽先“暂停领任务”（slots/<旧>.drain 写 pause），手上的任务照常做，网页照常用；
#   2. 新槽启动（不把 RUNNING 任务判为中断），健康检查通过后把 slots/active 改成新槽，新请求走新槽；
#   3. 旧槽改成“做完就退出”（写 exit）：手上的商品分析、拆视频、文案、出片提交都做完、正在处理的请求都返回后，自己正常退出；
#      已提交给供应商的出片由新槽按任务编号接着查，不会重提。
#   登录会话存在数据库里，切换不掉线。新槽起不来就撤掉暂停，旧槽继续服务，什么都不变。
# 数据库迁移要向前兼容（只加不删），因为交接期间新旧两版同时连同一个库。
set -euo pipefail
umask 077
ROOT="${LIGHTSHADOW_ROOT:-$HOME/apps/lightshadow-cloud}"
S="$ROOT/slots"
WAIT_EXIT="${WAIT_EXIT:-600}"   # deploy 前台等旧槽收尾的秒数；超时不杀，它做完会自己退出

say(){ printf '%s\n' "$*"; }
die(){ printf '失败：%s\n' "$*" >&2; exit 1; }
other(){ [ "$1" = blue ] && echo green || echo blue; }
active(){ cat "$S/active"; }
up(){ systemctl --user is-active --quiet "lightshadow-java@$1.service"; }
setenv(){ # setenv <槽> <键> <值>
  local f="$S/$1.env"; grep -q "^$2=" "$f" && sed -i "s#^$2=.*#$2=$3#" "$f" || echo "$2=$3" >> "$f"; }
port(){ sed -n "s/^$2=//p" "$S/$1.env"; }
healthy(){ # 本槽前端 → 本槽 Java 都通
  curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$(port "$1" WEB_PORT)/actuator/health" &&
  curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$(port "$1" WEB_PORT)/"; }

# 旧槽收尾结束后：删掉它的排空文件，在线槽以后重启时恢复“启动清场”
settle(){
  local a; a=$(active); local o; o=$(other "$a")
  if ! up "$o"; then
    rm -f "$S/$o.drain"
    setenv "$a" RECOVER true
    systemctl --user stop "lightshadow-web@$o.service" 2>/dev/null || true
  fi
}

status(){
  local a; a=$(active)
  for x in blue green; do
    local tag="空闲"; [ "$x" = "$a" ] && tag="在线"
    up "$x" && [ "$x" != "$a" ] && tag="收尾中（$(cat "$S/$x.drain" 2>/dev/null || echo 无排空标记)）"
    say "$x  $tag  版本 $(basename "$(readlink "$S/$x" 2>/dev/null || echo 无)")  java=$(systemctl --user is-active "lightshadow-java@$x" || true) web=$(systemctl --user is-active "lightshadow-web@$x" || true)  端口 web $(port "$x" WEB_PORT) / java $(port "$x" JAVA_PORT)"
  done
  say "入口 lightshadow-router：$(systemctl --user is-active lightshadow-router || true)，当前转发到 $a"
}

deploy(){
  local rel="$1"; [ -d "$rel" ] || rel="$ROOT/releases/$1"
  rel=$(cd "$rel" && pwd -P)
  [ -f "$rel/app.jar" ] && [ -f "$rel/react-server.cjs" ] && [ -f "$rel/web/index.html" ] || die "$rel 不是完整的版本目录（要有 app.jar、react-server.cjs、web/）"
  settle
  local a; a=$(active); local n; n=$(other "$a")
  up "$n" && die "$n 槽还在收尾上一次的任务（bg.sh status 查看），等它自己退出后再发布"
  say "在线 $a → 新版本装到 $n：$(basename "$rel")"

  ln -sfn "$rel" "$S/$n"
  rm -f "$S/$n.drain"
  setenv "$n" RECOVER false            # 旧槽手上的任务不能被判为中断

  echo pause > "$S/$a.drain"            # 旧槽暂停领新任务（照常服务网页、做完手上的）
  say "· $a 暂停领新任务"
  systemctl --user daemon-reload
  systemctl --user start "lightshadow-java@$n.service" "lightshadow-web@$n.service"
  local ok=false
  for i in $(seq 1 180); do
    if healthy "$n"; then ok=true; break; fi
    up "$n" || break
    sleep 1
  done
  if [ "$ok" != true ]; then
    systemctl --user stop "lightshadow-web@$n.service" "lightshadow-java@$n.service" || true
    rm -f "$S/$a.drain"
    journalctl --user -u "lightshadow-java@$n" -n 30 --no-pager || true
    die "$n 槽没有通过健康检查，已撤回；$a 继续服务，什么都没变"
  fi
  say "· $n 健康检查通过（${i}s）"

  echo "$n" > "$S/active.tmp" && mv "$S/active.tmp" "$S/active"
  say "· 新请求已切到 $n"
  systemctl --user enable --quiet "lightshadow-java@$n.service" "lightshadow-web@$n.service"
  systemctl --user disable --quiet "lightshadow-java@$a.service" "lightshadow-web@$a.service" 2>/dev/null || true

  echo exit > "$S/$a.drain"             # 旧槽做完手上的就退出
  say "· $a 收尾中：手上的任务做完后自动退出"
  for i in $(seq 1 "$WAIT_EXIT"); do up "$a" || break; sleep 1; done
  if up "$a"; then
    say "· $a 还有任务没做完，继续在后台收尾，做完会自己退出（bg.sh status 查看）"
  else
    settle; say "· $a 已退出"
  fi
  status
}

case "${1:-status}" in
  status) settle; status ;;
  deploy) [ $# -eq 2 ] || die "用法：bg.sh deploy <版本目录>"; deploy "$2" ;;
  rollback) settle; prev=$(readlink "$S/$(other "$(active)")") || die "空闲槽里没有版本"; deploy "$prev" ;;
  *) die "用法：bg.sh status | deploy <版本目录> | rollback" ;;
esac
