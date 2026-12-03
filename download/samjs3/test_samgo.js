const { SamGoCompiler } = require(__dirname + '/samgo-compiler.js');
const fs = require('fs');
const { execSync } = require('child_process');
const cases = [
  ['hello', 'package main\n\nfunc main() {\n\tfmt.Println("hello world")\n}', 'hello world\n'],
  ['num', 'package main\n\nfunc main() {\n\tfmt.Println(42)\n}', '42\n'],
  ['负数', 'package main\n\nfunc main() {\n\tfmt.Println(0 - 78)\n}', '-78\n'],
  ['变量算术', 'package main\n\nfunc main() {\n\tx := 5\n\ty := x * 2 + 1\n\tfmt.Println(y)\n}', '11\n'],
  ['除模', 'package main\n\nfunc main() {\n\tfmt.Println(17 / 5)\n\tfmt.Println(17 % 5)\n}', '3\n2\n'],
  ['if真', 'package main\n\nfunc main() {\n\tx := 10\n\tif x > 5 {\n\t\tfmt.Println("big")\n\t} else {\n\t\tfmt.Println("small")\n\t}\n}', 'big\n'],
  ['if假', 'package main\n\nfunc main() {\n\tx := 3\n\tif x > 5 {\n\t\tfmt.Println("big")\n\t} else {\n\t\tfmt.Println("small")\n\t}\n}', 'small\n'],
  ['for循环', 'package main\n\nfunc main() {\n\ts := 0\n\tfor i := 0; i < 10; i++ {\n\t\ts += i\n\t}\n\tfmt.Println(s)\n}', '45\n'],
  ['continue', 'package main\n\nfunc main() {\n\ts := 0\n\tfor i := 0; i < 10; i++ {\n\t\tif i % 2 == 0 {\n\t\t\tcontinue\n\t\t}\n\t\ts += i\n\t}\n\tfmt.Println(s)\n}', '25\n'],
  ['break', 'package main\n\nfunc main() {\n\tfor i := 0; i < 100; i++ {\n\t\tif i == 7 {\n\t\t\tbreak\n\t\t}\n\t\tfmt.Print(i)\n\t}\n\tfmt.Println("")\n}', '0123456\n'],
  ['逻辑与', 'package main\n\nfunc main() {\n\ta := 3\n\tb := 4\n\tif a > 0 && b > 0 {\n\t\tfmt.Println("pos")\n\t}\n\tif a > 5 || b > 5 {\n\t\tfmt.Println("big")\n\t} else {\n\t\tfmt.Println("small")\n\t}\n}', 'pos\nsmall\n'],
  ['多参数', 'package main\n\nfunc main() {\n\tfmt.Println("x =", 99, "y =", 3)\n}', 'x = 99 y = 3\n'],
  ['嵌套循环', 'package main\n\nfunc main() {\n\tfor i := 0; i < 3; i++ {\n\t\tfor j := 0; j < 2; j++ {\n\t\t\tfmt.Println(i * 10 + j)\n\t\t}\n\t}\n}', '0\n1\n10\n11\n20\n21\n'],
  ['自减', 'package main\n\nfunc main() {\n\tn := 5\n\tn--\n\tn--\n\tfmt.Println(n)\n}', '3\n'],
];
let pass = 0, fail = 0;
for(const [name, src, expect] of cases){
  try {
    const c = new SamGoCompiler();
    const r = c.compile(src, 'linux');
    const f = '/tmp/samgo_run.exe';
    fs.writeFileSync(f, Buffer.from(r.output));
    fs.chmodSync(f, 0o755);
    const out = execSync(f, {timeout: 5000}).toString();
    if(out === expect){ pass++; console.log('ok  ', name); }
    else { fail++; console.log('FAIL', name, ':: want', JSON.stringify(expect), 'got', JSON.stringify(out)); }
  } catch(e) {
    fail++;
    console.log('FAIL', name, '::', String(e.message).split('\n')[0].slice(0, 120));
  }
}
console.log('==== ' + pass + '/' + (pass + fail) + ' ====');
