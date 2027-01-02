set -u
S=$PWD/scratch; export CHROME=$(which google-chrome) PW=$PWD/node_modules/playwright-core/index.mjs; R=$PWD/out; mkdir -p $R
up(){ python3 $1/casebook.py --data $2 --port $3 --no-browser >$R/server-$3.log 2>&1 & for i in $(seq 50); do curl -s localhost:$3/api/ping >/dev/null && return; sleep .2; done; }
SHOTS=$R node tests/quick.mjs > $R/quick.txt 2>&1 &
quick=$!
node tests/quick.mjs > $R/quick2.txt 2>&1 &
quick2=$!
git worktree add -q $RUNNER_TEMP/old cdd0789
D=$RUNNER_TEMP/d; mkdir -p $D/demo $D/rel docs-new; up . $D/demo 8801; up . $D/rel 8802
BASE=http://127.0.0.1:8802 DATA=$D/rel OUT=$PWD/docs node $S/related.mjs > $R/related.txt 2>&1 &
rel=$!
BASE=http://127.0.0.1:8801 OUT=$PWD/docs node $S/demo.mjs > $R/demo.txt 2>&1
K=$(node $S/seed.mjs http://127.0.0.1:8801 2>$R/seed.txt); echo "key $K" >> $R/seed.txt
cp -r $D/demo $D/before; cp -r $D/demo $D/looks; up $RUNNER_TEMP/old $D/before 8803; up . $D/looks 8804
node $S/views.mjs http://127.0.0.1:8801 $K $R/views after > $R/views.txt 2>&1
node $S/views.mjs http://127.0.0.1:8803 $K $R/views before >> $R/views.txt 2>&1
wait $quick $quick2 $rel; for i in 3 4; do node tests/quick.mjs > $R/quick$i.txt 2>&1 & done
BASE=http://127.0.0.1:8804 PAPER=$K SHOTS=$R/looks node tests/looks.mjs > $R/looks.txt 2>&1
for i in $(seq 60); do grep -q passed $R/quick3.txt && grep -q passed $R/quick4.txt && break; sleep 2; done; rm -rf $R/looks; for f in $R/*.txt; do echo "== $f"; tail -n 3 $f; done; true
