/* 四个真实仓失败的最小复现 */
'use strict';
const fs = require('fs');
eval(fs.readFileSync('/home/z/my-project/download/samjs3/cpp.js', 'utf8'));
const CASES = [
  ['swap-ref', '#include <iostream>\nusing namespace std;\ntemplate <typename T>\nvoid myswap(T *arr, int i, int j) { std::swap(arr[i], arr[j]); }\nint main() { int a[] = {1, 2}; myswap(a, 0, 1); cout << a[0] << a[1] << endl; return 0; }', '21'],
  ['is_sorted-it', '#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\ntemplate <typename T>\nvoid rev(std::vector<T> &arr, int s, int e) { while (s < e) { T t = arr[s]; arr[s] = arr[e]; arr[e] = t; s++; e--; } }\nint main() { vector<int> v; v.push_back(1); v.push_back(2); rev(v, 0, 1); cout << std::is_sorted(v.begin(), v.end()) << v[0] << v[1] << endl; return 0; }', '021'],
  ['nttp', '#include <iostream>\n#include <array>\nusing namespace std;\ntemplate <typename T, std::size_t N>\nvoid first(std::array<T, N> &a) { cout << a[0] << " N=" << N << endl; }\nint main() { std::array<int, 3> a; a[0] = 7; first(a); return 0; }', '7 N=3'],
  ['nstpl', '#include <iostream>\n#include <list>\nusing namespace std;\nnamespace graph {\ntemplate <typename T>\nclass Graph {\npublic:\n  void addNode(T v) { cout << "add " << v << endl; }\n};\n}\nint main() { graph::Graph<int> g; g.addNode(5); return 0; }', 'add 5'],
  ['nstpl-member', '#include <iostream>\n#include <list>\n#include <map>\nusing namespace std;\nnamespace graph {\ntemplate <typename T>\nclass Graph {\npublic:\n  Graph() = default;\n  std::map<T, std::list<T> > adj;\n  void addEdge(T a, T b) { adj[a].push_back(b); cout << adj.size() << " " << adj[a].size() << endl; }\n};\n}\nint main() { graph::Graph<int> g; g.addEdge(1, 2); return 0; }', '1 1'],
];
(async () => {
  for (const [n, c, want] of CASES) {
    const cap = [];
    try {
      const r = await Cpp.run({code: c, out: (s) => cap.push(s), err: (s) => cap.push(s), stdin: ''});
      const out = cap.join('');
      console.log((r.ok && out.includes(want) ? 'ok   ' : 'FAIL '), n, r.ok ? '' : String(r.error || '').split('\n').slice(-2).join(' ').slice(0, 140), 'OUT:' + JSON.stringify(out.slice(0, 80)));
    } catch (e) { console.log('THROW', n, String(e && e.message || e).slice(0, 120)); }
  }
})();
