'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/go.js', 'utf8'));
const u3 = 'package main\nimport ( "encoding/json"; "fmt" )\nfunc main() {\n  var m map[string]int\n  s := []byte("{\"x\": 4}")\n  err := json.Unmarshal(s, &m)\n  fmt.Println(err)\n}';
const toks = globalThis.__goLex(u3);
let ln = 1, buf = [];
for(const t of toks){
  buf.push(t.t + (t.v !== undefined && t.t !== 'NEWLINE' ? ':' + String(t.v).slice(0, 18) : ''));
  if(t.t === 'NEWLINE' || t.t === 'EOF'){ if(ln >= 3) console.log('L' + ln + ':', buf.join(' ')); ln++; buf = []; if(t.t === 'EOF') break; }
}
try {
  globalThis.__goParse(u3);
  console.log('parse OK');
} catch(e){
  console.log('parse ERR:', e.message);
}
