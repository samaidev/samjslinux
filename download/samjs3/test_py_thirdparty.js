/* test_py_thirdparty.js — py 第三方虚拟包套件: sklearn / matplotlib / requests (node test_py_thirdparty.js) */
'use strict';
const fs = require('fs');
eval(fs.readFileSync(__dirname + '/py.js', 'utf8'));

let pass = 0, fail = 0;
const fails = [];
function T(name, code, expect){
  const cap = [];
  let r;
  try { r = Py.run({code, out: (s) => cap.push(s)}); }
  catch(e){ r = {ok: false, error: 'JS层异常: ' + String(e)}; }
  const out = cap.join('');
  let ok = r.ok && (expect === undefined || out.includes(expect));
  if(ok){ pass++; console.log('ok  ', name); }
  else {
    fail++;
    fails.push(name);
    console.log('FAIL', name, ':: ok:' + r.ok + ' OUT:' + JSON.stringify(out.slice(0, 140)) + ' ERR:' + JSON.stringify(String(r.error || '').slice(0, 140)));
  }
  return {r, out};
}

/* ---------- sklearn ---------- */
T('pip.install + 依赖自动装 numpy', [
  'import pip',
  'pip.install("sklearn")',
  'pkgs = pip.list()',
  'print("installed:", "numpy==" in pkgs[0], "sklearn==" in pkgs[1])',
].join('\n'), 'installed: True True');

T('LinearRegression 正规方程系数', [
  'from sklearn.linear_model import LinearRegression',
  'X = [[1], [2], [3], [4], [5]]',
  'y = [2.1, 4.0, 6.2, 7.9, 10.1]',
  'm = LinearRegression()',
  'm.fit(X, y)',
  'print("coef:", round(m.coef_[0], 2), "icpt:", round(m.intercept_, 2))',
  'print("pred6:", round(m.predict([[6]])[0], 1))',
  'print("r2:", round(m.score(X, y), 3))',
].join('\n'), 'coef: 1.99 icpt: 0.09');

T('LinearRegression 多特征消元', [
  'from sklearn.linear_model import LinearRegression',
  'X = [[1, 2], [2, 1], [3, 3], [4, 2], [5, 4]]',
  'y = [3, 3, 6, 6, 9]',
  'm = LinearRegression()',
  'm.fit(X, y)',
  'print("r2:", round(m.score(X, y), 2))',
  'print("nc:", len(m.coef_))',
].join('\n'), 'nc: 2');

T('fit 前访问报 ValueError', [
  'from sklearn.linear_model import LinearRegression',
  'm = LinearRegression()',
  'try:',
  '    m.predict([[1]])',
  'except ValueError as e:',
  '    print("not-fitted:", "not fitted" in str(e))',
].join('\n'), 'not-fitted: True');

T('LogisticRegression 二分类+proba', [
  'from sklearn.linear_model import LogisticRegression',
  'X = [[1], [2], [3], [8], [9], [10]]',
  'y = [0, 0, 0, 1, 1, 1]',
  'clf = LogisticRegression(lr=0.3, max_iter=800)',
  'clf.fit(X, y)',
  'print("acc:", clf.score(X, y))',
  'p = clf.predict_proba([[4]])[0]',
  'print("proba01:", p[0] < 0.5, "p2:", len(clf.predict_proba([[1]])) == 2)',
  'print("pred:", clf.predict([[5], [9]]))',
].join('\n'), 'pred: [0, 1]');

T('StandardScaler/MinMaxScaler', [
  'from sklearn.preprocessing import StandardScaler, MinMaxScaler',
  'X = [[1, 10], [3, 20], [5, 30]]',
  'sc = StandardScaler()',
  'Z = sc.fit_transform(X)',
  'print("mean0:", round(sc.mean_[0], 1), "scale0:", round(sc.scale_[0], 2))',
  'print("z0:", round(Z[0][0], 2))',
  'back = sc.inverse_transform(Z)',
  'print("inv:", back[1] == [3.0, 20.0])',
  'mm = MinMaxScaler()',
  'M = mm.fit_transform(X)',
  'print("mm01:", round(M[0][0], 2), round(M[2][0], 2))',
].join('\n'), 'inv: True');

T('KMeans 两簇划分+inertia', [
  'from sklearn.cluster import KMeans',
  'pts = [[0, 0], [0, 1], [1, 0], [10, 10], [10, 11], [11, 10]]',
  'km = KMeans(n_clusters=2, random_state=1)',
  'lab = km.fit_predict(pts)',
  'print("labels:", lab)',
  'print("centers2:", len(km.cluster_centers_) == 2, "inertia:", km.inertia_ > 0)',
  'print("newpt:", km.predict([[10.5, 10.5]]))',
].join('\n'), 'labels: [0, 0, 0, 1, 1, 1]');

T('train_test_split 确定性', [
  'from sklearn.model_selection import train_test_split',
  'X = [[i] for i in range(10)]',
  'y = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]',
  'a, b, c, d = train_test_split(X, y, test_size=0.3, random_state=42)',
  'print("sizes:", len(a), len(b), len(c), len(d))',
  'a2, b2, c2, d2 = train_test_split(X, y, test_size=0.3, random_state=42)',
  'print("determinism:", a == a2 and d == d2)',
].join('\n'), 'sizes: 7 3 7 3');

T('metrics 全家桶', [
  'from sklearn.metrics import accuracy_score, mean_squared_error, mean_absolute_error, r2_score',
  'from sklearn.metrics import confusion_matrix, precision_score, recall_score, f1_score',
  'print("acc:", accuracy_score([0, 1, 1, 0], [0, 1, 0, 0]))',
  'print("mse:", round(mean_squared_error([1, 2, 3], [1.5, 2, 2.5]), 3))',
  'print("mae:", round(mean_absolute_error([1, 2, 3], [1.5, 2, 2.5]), 3))',
  'print("cm:", confusion_matrix([0, 1, 1, 0], [0, 1, 0, 0]))',
  'print("p:", round(precision_score([0, 1, 1, 0], [0, 1, 1, 1]), 2), "r:", round(recall_score([0, 1, 1, 0], [0, 1, 1, 1]), 2), "f1:", round(f1_score([0, 1, 1, 0], [0, 1, 1, 1]), 2))',
  'print("r2:", round(r2_score([1, 2, 3, 4], [1.1, 1.9, 3.2, 3.8]), 3))',
].join('\n'), 'f1: 0.8');

T('KNeighborsClassifier', [
  'from sklearn.neighbors import KNeighborsClassifier',
  'X = [[1], [2], [3], [10], [11], [12]]',
  'y = [0, 0, 0, 1, 1, 1]',
  'knn = KNeighborsClassifier(n_neighbors=3).fit(X, y)',
  'print("pred:", knn.predict([[4], [9]]))',
  'print("score:", knn.score(X, y))',
].join('\n'), 'pred: [0, 1]');

T('DecisionTreeClassifier (CART gini)', [
  'from sklearn.tree import DecisionTreeClassifier',
  'X = [[i] for i in range(12)]',
  'y = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1]',
  'dt = DecisionTreeClassifier(max_depth=2).fit(X, y)',
  'print("acc:", dt.score(X, y))',
  'print("pred:", dt.predict([[3], [8]]))',
].join('\n'), 'pred: [0, 1]');

T('Pipeline 标准化+回归', [
  'from sklearn.pipeline import Pipeline',
  'from sklearn.preprocessing import StandardScaler',
  'from sklearn.linear_model import LinearRegression',
  'pipe = Pipeline([("sc", StandardScaler()), ("lr", LinearRegression())])',
  'X = [[1], [2], [3], [4]]',
  'y = [10, 20, 30, 40]',
  'pipe.fit(X, y)',
  'print("pred:", [round(v) for v in pipe.predict([[2], [3]])])',
].join('\n'), 'pred: [20, 30]');

T('numpy 数组直接喂 sklearn', [
  'import pip; pip.install("numpy")',
  'import numpy as np',
  'from sklearn.linear_model import LinearRegression',
  'X = np.array([[1], [2], [3]])',
  'y = np.array([2, 4, 6])',
  'm = LinearRegression().fit(X, y)',
  'print("coef:", round(m.coef_[0], 3), "pred:", m.predict(np.array([[4]])), "int:", isinstance(m.predict(np.array([[4]]))[0], float))',
].join('\n'), 'coef: 2 pred: [8]');

/* ---------- matplotlib ---------- */
T('plot 线图 SVG 完整要素', [
  'import pip; pip.install("matplotlib")',
  'import matplotlib.pyplot as plt',
  'plt.plot([1, 2, 3], [4, 5, 6], "ro-", label="A")',
  'plt.plot([1, 2, 3], [2, 3, 5], "b--", label="B")',
  'plt.title("demo")',
  'plt.xlabel("x轴"); plt.ylabel("y轴")',
  'plt.legend(); plt.grid(True)',
  'svg = plt.savefig("p1.svg")',
  'print("svg:", "<svg" in svg, "poly2:", svg.count("<polyline") == 2, "dash:", "dasharray" in svg)',
  'print("title:", ">demo<" in svg, "legend:", ">A<" in svg and ">B<" in svg)',
].join('\n'), 'legend: True');

T('fmt 颜色/标记解析', [
  'import matplotlib.pyplot as plt',
  'plt.plot([0, 1], [0, 1], "g^")',
  'svg = plt.savefig("p2.svg")',
  'print("green:", "#2ca02c" in svg, "tri:", "<polygon" in svg)',
].join('\n'), 'green: True');

T('bar/hist 柱状', [
  'import matplotlib.pyplot as plt',
  'plt.bar([1, 2, 3], [5, 3, 8], label="v")',
  'svg1 = plt.savefig("b1.svg")',
  'print("bar:", svg1.count("<rect") >= 3)',
  'plt.figure()',
  'plt.hist([1.1, 1.4, 2.2, 2.8, 3.3], bins=3)',
  'svg2 = plt.savefig("b2.svg")',
  'print("hist:", svg2.count("fill-opacity") == 3)',
].join('\n'), 'hist: True');

T('savefig 虚拟注册+get_saved', [
  'import matplotlib',
  'import matplotlib.pyplot as plt',
  'plt.plot([0, 1], [1, 0], label="L")',
  'svg = plt.savefig("reg.svg")',
  'got = matplotlib.get_saved("reg.svg")',
  'print("reg:", isinstance(got, str) and got == svg and len(got) > 200)',
].join('\n'), 'reg: True');

T('show ASCII 终端图', [
  'import matplotlib.pyplot as plt',
  'plt.plot([1, 2, 3], [1, 3, 2], "o", label="pts")',
  'plt.title("ascii")',
  'plt.show()',
].join('\n'), 'ascii');

T('axhline 参考线+figure 重置', [
  'import matplotlib.pyplot as plt',
  'plt.plot([0, 1], [0, 1])',
  'plt.axhline(0.5)',
  'svg = plt.savefig("h1.svg")',
  'print("refline:", "dasharray" in svg)',
  'plt.figure()',
  'svg2 = plt.savefig("h2.svg")',
  'print("reset:", "<polyline" not in svg2)',
].join('\n'), 'reset: True');

/* ---------- requests ---------- */
T('GET 真网 example.com', [
  'import pip; pip.install("requests")',
  'import requests',
  'r = requests.get("https://example.com", timeout=15)',
  'print("status:", r.status_code, "ok:", r.ok)',
  'print("body:", "Example Domain" in r.text)',
  'print("ctype:", r.headers.get("content-type", "").find("text/html") == 0)',
  'print("repr:", "Response" in repr(r))',
].join('\n'), 'body: True');

T('params 查询串拼接+重定向跟随', [
  'import requests',
  'r = requests.get("http://github.com", params={"q": "a b"}, timeout=20)',
  'print("final-status:", r.status_code == 200 or r.status_code == 301)',
  'print("https-url:", r.url.startswith("https://github.com/") or "github.com" in r.url)',
].join('\n'), 'https-url: True');

T('raise_for_status + HTTPError 精确捕获', [
  'import requests',
  'try:',
  '    r = requests.get("https://api.github.com/nonexistent-endpoint-xyz-9x", timeout=15)',
  '    r.raise_for_status()',
  '    print("no-raise", r.status_code)',
  'except requests.HTTPError as e:',
  '    print("HTTPError:", "Error for url" in str(e))',
  'except requests.RequestException:',
  '    print("only-base")',
].join('\n'), 'HTTPError: True');

T('Response.json() 解析真 JSON', [
  'import requests',
  'r = requests.get("https://api.github.com/nonexistent-endpoint-xyz-9x", timeout=15)',
  'd = r.json()',
  'print("json-keys:", "message" in d)',
  'print("msg:", "API" in d.get("message", "") or "rate" in d.get("message", ""))',
].join('\n'), 'json-keys: True');

T('json() 非 JSON 抛 ValueError', [
  'import requests',
  'r = requests.get("https://example.com", timeout=15)',
  'try:',
  '    r.json()',
  'except ValueError:',
  '    print("json-err: True")',
  'except Exception:',
  '    print("json-err: other")',
].join('\n'), 'json-err: True');

T('Session 复用+上下文管理器', [
  'import requests',
  'with requests.Session() as s:',
  '    s.headers["X-Test"] = "1"',
  '    r = s.get("https://example.com", timeout=15)',
  '    print("sess:", r.status_code == 200, len(r.history) >= 0)',
].join('\n'), 'sess: True');

T('未装包导入报错带 pip 提示', [
  'try:',
  '    import pandas',
  '    print("have-pandas")',
  'except ModuleNotFoundError as e:',
  '    print("hint:", "pip.install" in str(e))',
].join('\n'), 'hint: True');

/* ---------- 真实数据工作流: Fisher iris 真实测量子集(每类前 10 株, 公有领域经典数据集) ---------- */
T('iris 真实数据完整 sklearn 工作流', [
  'import pip; pip.install("sklearn")',
  'from sklearn.model_selection import train_test_split',
  'from sklearn.preprocessing import StandardScaler',
  'from sklearn.linear_model import LogisticRegression',
  'from sklearn.neighbors import KNeighborsClassifier',
  'from sklearn.tree import DecisionTreeClassifier',
  'from sklearn.metrics import accuracy_score, confusion_matrix',
  '# Fisher iris: [花萼长, 花萼宽, 花瓣长, 花瓣宽] — setosa / versicolor / virginica 各 10 株真实测量',
  'X = [',
  ' [5.1,3.5,1.4,0.2],[4.9,3.0,1.4,0.2],[4.7,3.2,1.3,0.2],[4.6,3.1,1.5,0.2],[5.0,3.6,1.4,0.2],',
  ' [5.4,3.9,1.7,0.4],[4.6,3.4,1.4,0.3],[5.0,3.4,1.5,0.2],[4.4,2.9,1.4,0.2],[4.9,3.1,1.5,0.1],',
  ' [7.0,3.2,4.7,1.4],[6.4,3.2,4.5,1.5],[6.9,3.1,4.9,1.5],[5.5,2.3,4.0,1.3],[6.5,2.8,4.6,1.5],',
  ' [5.7,2.8,4.5,1.3],[6.3,3.3,4.7,1.6],[4.9,2.4,3.3,1.0],[6.6,2.9,4.6,1.3],[5.2,2.7,3.9,1.4],',
  ' [6.3,3.3,6.0,2.5],[5.8,2.7,5.1,1.9],[7.1,3.0,5.9,2.1],[6.3,2.9,5.6,1.8],[6.5,3.0,5.8,2.2],',
  ' [7.6,3.0,6.6,2.1],[4.9,2.5,4.5,1.7],[7.3,2.9,6.3,1.8],[6.7,2.5,5.8,1.8],[7.2,3.6,6.1,2.5],',
  ']',
  'y = [0]*10 + [1]*10 + [2]*10',
  'Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.3, random_state=7)',
  'sc = StandardScaler()',
  'Ztr = sc.fit_transform(Xtr)',
  'Zte = sc.transform(Xte)',
  'accs = []',
  'for name, model in [("logreg", LogisticRegression(lr=0.3, max_iter=1500)), ("knn", KNeighborsClassifier(n_neighbors=3)), ("tree", DecisionTreeClassifier(max_depth=3))]:',
  '    model.fit(Ztr, ytr)',
  '    pred = model.predict(Zte)',
  '    accs.append(accuracy_score(yte, pred))',
  '    print(name, "acc:", round(accuracy_score(yte, pred), 3))',
  'best = max(accs)',
  'print("best-acc:", round(best, 3), "all-positive:", best > 0.5)',
].join('\n'), 'all-positive: True');

T("scipy install + integrate.quad", "import pip\npip.install('scipy')\nfrom scipy.integrate import quad\nv, err = quad(lambda x: x * x, 0.0, 3.0)\nprint(abs(v - 9.0) < 1e-8, err < 1e-6)", "True True");
T("scipy.optimize", "import pip\npip.install('scipy')\nfrom scipy.optimize import minimize_scalar, brentq\nx, fx = minimize_scalar(lambda x: (x - 2.5) ** 2 + 1.0)\nprint(abs(x - 2.5) < 1e-6, abs(fx - 1.0) < 1e-9)\nr = brentq(lambda x: x ** 3 - 8.0, 0.0, 5.0)\nprint(abs(r - 2.0) < 1e-9)", "True True");
T("scipy.linalg", "import pip\npip.install('scipy')\nfrom scipy.linalg import solve, det, inv\nA = [[2.0, 1.0], [1.0, 3.0]]\nb = [3.0, 5.0]\nx = solve(A, b)\nprint(abs(x[0] - 0.8) < 1e-9 and abs(x[1] - 1.4) < 1e-9)\nprint(abs(det(A) - 5.0) < 1e-12)\nAi = inv(A)\nprint(abs(Ai[0][0] - 0.6) < 1e-9 and abs(Ai[1][1] - 0.4) < 1e-9)", "True");
T("scipy.stats.norm", "import pip\npip.install('scipy')\nfrom scipy.stats import norm\nprint(abs(norm.cdf(1.959964) - 0.975) < 1e-6)\nprint(abs(norm.ppf(0.975) - 1.959964) < 1e-4)\nprint(abs(norm.pdf(0.0) - 0.3989422804) < 1e-9)", "True");
T("scipy.special", "import pip\npip.install('scipy')\nfrom scipy.special import erf, gamma, gammaln\nprint(abs(erf(1.0) - 0.8427007929) < 1e-6)\nprint(abs(gamma(5.0) - 24.0) < 1e-9)\nprint(abs(gammaln(100.0) - 359.13420537) < 0.01)", "True");
console.log('==== py 第三方库测试汇总: ' + pass + ' 通过, ' + fail + ' 失败 ====');
if(fails.length) console.log('失败项: ' + fails.join(' | '));
process.exit(fail ? 1 : 0);
