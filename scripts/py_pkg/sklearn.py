# sklearn.py — mini-scikit-learn: 经典机器学习算法 (纯 Python 自研实现)
# API 对齐 scikit-learn: linear_model/cluster/preprocessing/model_selection/metrics/neighbors/tree
# 内部纯列表实现; numpy 数组经 _tolist 归一化后统一处理
import math


# ---------- 独立 PRNG (xorshift32): 隔离用户全局 random 状态, 确定性 random_state ----------
class _RNG:
    def __init__(self, seed):
        s = 88172645
        if seed is not None:
            s = int(seed) & 0x7FFFFFFF
        self.s = s or 88172645

    def random(self):
        x = self.s
        x ^= (x << 13) & 0xFFFFFFFF
        x ^= x >> 17
        x ^= (x << 5) & 0xFFFFFFFF
        self.s = x
        return (x & 0xFFFFFF) / 16777216.0

    def randrange(self, n):
        return int(self.random() * n) % n if n > 0 else 0

    def shuffle(self, seq):
        for i in range(len(seq) - 1, 0, -1):
            j = self.randrange(i + 1)
            seq[i], seq[j] = seq[j], seq[i]


# ---------- 输入归一化: numpy.ndarray(有 tolist) / 列表 / 标量 ----------
def _tolist(x):
    if x is None:
        return None
    if isinstance(x, list):
        return x
    if hasattr(x, 'tolist'):
        return x.tolist()
    return list(x)


def _as_2d(X):
    X = _tolist(X)
    out = []
    for row in X:
        if isinstance(row, list):
            out.append([float(v) for v in row])
        else:
            out.append([float(row)])
    return out


def _as_1d(y):
    y = _tolist(y)
    out = []
    for v in y:
        if isinstance(v, list):
            out.append(v[0])
        else:
            out.append(v)
    return out


def _clone_2d(X):
    return [list(r) for r in X]


# ---------- linear_model ----------
class _LinRegBase:
    def _check_fitted(self):
        if not hasattr(self, 'coef_') or self.coef_ is None:
            raise ValueError('This ' + type(self).__name__ + ' instance is not fitted yet. Call fit first.')

    def _predict_values(self, X):
        X2 = _as_2d(X)
        out = []
        for row in X2:
            s = self.intercept_
            for k in range(len(row)):
                s = s + self.coef_[k] * row[k]
            out.append(s)
        return out


class LinearRegression(_LinRegBase):
    def __init__(self, fit_intercept=True):
        self.fit_intercept = fit_intercept
        self.coef_ = None
        self.intercept_ = 0.0
        self.n_features_in_ = 0

    def fit(self, X, y):
        X2 = _as_2d(X)
        y1 = [float(v) for v in _as_1d(y)]
        n = len(X2)
        if n != len(y1):
            raise ValueError('X 与 y 样本数不一致: ' + str(n) + ' vs ' + str(len(y1)))
        self.n_features_in_ = len(X2[0]) if n > 0 else 0
        m = self.n_features_in_
        # 正规方程: 一步高斯消元求解 (X^T X + 正则) w = X^T y; 单特征用闭式
        if m == 1:
            sx = 0.0
            sy = 0.0
            sxx = 0.0
            sxy = 0.0
            for i in range(n):
                sx += X2[i][0]
                sy += y1[i]
                sxx += X2[i][0] * X2[i][0]
                sxy += X2[i][0] * y1[i]
            if self.fit_intercept:
                denom = n * sxx - sx * sx
                if denom == 0:
                    self.coef_ = [0.0]
                    self.intercept_ = sy / n
                else:
                    self.coef_ = [(n * sxy - sx * sy) / denom]
                    self.intercept_ = (sy - self.coef_[0] * sx) / n
            else:
                self.coef_ = [sxy / sxx if sxx != 0 else 0.0]
                self.intercept_ = 0.0
            return self
        # 多特征: 增广矩阵 A = [[X,1]]^T·[X,1], b = [X,1]^T·y, 高斯消元
        dim = m + 1 if self.fit_intercept else m
        A = []
        for i in range(dim):
            A.append([0.0] * (dim + 1))
        for t in range(n):
            row = [v for v in X2[t]]
            if self.fit_intercept:
                row.append(1.0)
            for i in range(dim):
                for j in range(dim):
                    A[i][j] += row[i] * row[j]
                A[i][dim] += row[i] * y1[t]
        # 高斯-约当消元 (对角小值正则防奇异)
        for i in range(dim):
            A[i][i] += 1e-10
        for i in range(dim):
            p = i
            for r in range(i + 1, dim):
                if abs(A[r][i]) > abs(A[p][i]):
                    p = r
            if abs(A[p][i]) < 1e-14:
                continue
            A[i], A[p] = A[p], A[i]
            for r in range(dim):
                if r != i and A[r][i] != 0:
                    fac = A[r][i] / A[i][i]
                    for c in range(i, dim + 1):
                        A[r][c] -= fac * A[i][c]
        sol = [0.0] * dim
        for i in range(dim):
            if abs(A[i][i]) > 1e-14:
                sol[i] = A[i][dim] / A[i][i]
        if self.fit_intercept:
            self.coef_ = sol[:m]
            self.intercept_ = sol[m]
        else:
            self.coef_ = sol[:m]
            self.intercept_ = 0.0
        return self

    def predict(self, X):
        self._check_fitted()
        return self._predict_values(X)

    def score(self, X, y):
        self._check_fitted()
        y1 = [float(v) for v in _as_1d(y)]
        pred = self.predict(X)
        mean = sum(y1) / len(y1)
        ss_res = 0.0
        ss_tot = 0.0
        for i in range(len(y1)):
            ss_res += (y1[i] - pred[i]) ** 2
            ss_tot += (y1[i] - mean) ** 2
        if ss_tot == 0:
            return 1.0 if ss_res == 0 else 0.0
        return 1.0 - ss_res / ss_tot


def _sigmoid(z):
    if z >= 0:
        return 1.0 / (1.0 + math.exp(-z))
    e = math.exp(z)
    return e / (1.0 + e)


class LogisticRegression(_LinRegBase):
    def __init__(self, lr=0.1, max_iter=1000, fit_intercept=True):
        self.lr = lr
        self.max_iter = max_iter
        self.fit_intercept = fit_intercept
        self.coef_ = None
        self.intercept_ = 0.0
        self.classes_ = None
        self.n_iter_ = 0

    def fit(self, X, y):
        X2 = _as_2d(X)
        y1 = _as_1d(y)
        classes = sorted(set(y1))
        if len(classes) < 2:
            raise ValueError('LogisticRegression 至少需要 2 个类别, 实际类别数: ' + str(len(classes)))
        self.classes_ = classes
        if len(classes) > 2:
            return self._fit_softmax(X2, y1)
        neg, pos = classes[0], classes[1]
        t = [1.0 if v == pos else 0.0 for v in y1]
        m = len(X2[0])
        w = [0.0] * m
        b = 0.0
        n = len(X2)
        it = 0
        for it in range(self.max_iter):
            gw = [0.0] * m
            gb = 0.0
            for i in range(n):
                z = b
                for k in range(m):
                    z += w[k] * X2[i][k]
                p = _sigmoid(z)
                err = p - t[i]
                for k in range(m):
                    gw[k] += err * X2[i][k]
                gb += err
            maxg = 0.0
            for k in range(m):
                gw[k] /= n
                if abs(gw[k]) > maxg:
                    maxg = abs(gw[k])
            gb /= n
            if abs(gb) > maxg:
                maxg = abs(gb)
            for k in range(m):
                w[k] -= self.lr * gw[k]
            b -= self.lr * gb
            if maxg < 1e-8:
                break
        self.n_iter_ = it + 1
        self.coef_ = w
        self.intercept_ = b
        self.W_ = None
        self.b_ = None
        return self

    def _fit_softmax(self, X2, y1):
        # softmax 多分类: 交叉熵梯度下降 (数值稳定 max-shift)
        classes = self.classes_
        k = len(classes)
        n = len(X2)
        m = len(X2[0])
        W = [[0.0] * m for _ in range(k)]
        b = [0.0] * k
        T = []
        for i in range(n):
            row = [0.0] * k
            row[classes.index(y1[i])] = 1.0
            T.append(row)
        it = 0
        for it in range(self.max_iter):
            gW = [[0.0] * m for _ in range(k)]
            gb = [0.0] * k
            mg = 0.0
            for i in range(n):
                z = []
                mx = None
                for c in range(k):
                    s2 = b[c]
                    for j in range(m):
                        s2 += W[c][j] * X2[i][j]
                    z.append(s2)
                    if mx is None or s2 > mx:
                        mx = s2
                e = [math.exp(z[c] - mx) for c in range(k)]
                tot = sum(e)
                for c in range(k):
                    err = e[c] / tot - T[i][c]
                    if abs(err / n) > mg:
                        mg = abs(err / n)
                    gb[c] += err
                    for j in range(m):
                        gW[c][j] += err * X2[i][j]
            for c in range(k):
                b[c] -= self.lr * gb[c] / n
                for j in range(m):
                    W[c][j] -= self.lr * gW[c][j] / n
            if mg < 1e-9:
                break
        self.n_iter_ = it + 1
        self.W_ = W
        self.b_ = b
        self.coef_ = [[W[c][j] for c in range(k)] for j in range(m)]
        self.intercept_ = 0.0
        return self

    def _softmax_rows(self, X):
        X2 = _as_2d(X)
        classes = self.classes_
        k = len(classes)
        out = []
        for row in X2:
            z = []
            mx = None
            for c in range(k):
                s2 = self.b_[c]
                for j in range(len(row)):
                    s2 += self.W_[c][j] * row[j]
                z.append(s2)
                if mx is None or s2 > mx:
                    mx = s2
            e = [math.exp(z[c] - mx) for c in range(k)]
            tot = sum(e)
            out.append([e[c] / tot for c in range(k)])
        return out

    def _proba_pos(self, X):
        X2 = _as_2d(X)
        out = []
        m = len(self.coef_)
        for row in X2:
            z = self.intercept_
            for k in range(m):
                z += self.coef_[k] * row[k]
            out.append(_sigmoid(z))
        return out

    def _proba_all(self, X):
        self._check_fitted()
        if self.W_ is not None:
            return self._softmax_rows(X)
        p = self._proba_pos(X)
        return [[1.0 - v, v] for v in p]

    def predict_proba(self, X):
        return self._proba_all(X)

    def predict(self, X):
        probs = self._proba_all(X)
        return [self.classes_[row.index(max(row))] for row in probs]

    def score(self, X, y):
        self._check_fitted()
        pred = self.predict(X)
        y1 = _as_1d(y)
        c = 0
        for i in range(len(y1)):
            if pred[i] == y1[i]:
                c += 1
        return c / len(y1) if len(y1) else 0.0


# ---------- cluster ----------
class KMeans:
    def __init__(self, n_clusters=8, max_iter=300, random_state=None):
        self.n_clusters = n_clusters
        self.max_iter = max_iter
        self.random_state = random_state
        self.cluster_centers_ = None
        self.labels_ = None
        self.inertia_ = None
        self.n_iter_ = 0

    def fit(self, X):
        X2 = _as_2d(X)
        n = len(X2)
        k = min(self.n_clusters, n)
        rng = _RNG(self.random_state)
        # k-means++ 风格初始化: 首点随机, 之后按最近中心距离平方加权采样
        centers = [list(X2[rng.randrange(n)])]
        while len(centers) < k:
            d2 = []
            for p in X2:
                best = min(sum((p[j] - c[j]) ** 2 for j in range(len(p))) for c in centers)
                d2.append(best)
            tot = sum(d2)
            if tot <= 0:
                centers.append(list(X2[rng.randrange(n)]))
                continue
            r = rng.random() * tot
            acc = 0.0
            idx = n - 1
            for i in range(n):
                acc += d2[i]
                if acc >= r:
                    idx = i
                    break
            centers.append(list(X2[idx]))
        labels = [0] * n
        m = len(X2[0])
        it = 0
        for it in range(self.max_iter):
            moved = False
            inertia = 0.0
            for i in range(n):
                best, bi = None, 0
                for ci in range(k):
                    d = sum((X2[i][j] - centers[ci][j]) ** 2 for j in range(m))
                    if best is None or d < best:
                        best, bi = d, ci
                if labels[i] != bi:
                    moved = True
                    labels[i] = bi
                inertia += best
            # 更新中心
            newc = []
            for ci in range(k):
                pts = [X2[i] for i in range(n) if labels[i] == ci]
                if not pts:
                    newc.append(list(X2[rng.randrange(n)]))
                else:
                    c = [0.0] * m
                    for p in pts:
                        for j in range(m):
                            c[j] += p[j]
                    newc.append([c[j] / len(pts) for j in range(m)])
            centers = newc
            self.inertia_ = inertia
            if not moved:
                break
        self.n_iter_ = it + 1
        self.labels_ = labels
        self.cluster_centers_ = centers
        return self

    def predict(self, X):
        if self.cluster_centers_ is None:
            raise ValueError('This KMeans instance is not fitted yet. Call fit first.')
        X2 = _as_2d(X)
        k = len(self.cluster_centers_)
        m = len(self.cluster_centers_[0])
        out = []
        for p in X2:
            best, bi = None, 0
            for ci in range(k):
                d = sum((p[j] - self.cluster_centers_[ci][j]) ** 2 for j in range(m))
                if best is None or d < best:
                    best, bi = d, ci
            out.append(bi)
        return out

    def fit_predict(self, X):
        self.fit(X)
        return self.labels_


# ---------- preprocessing ----------
class StandardScaler:
    def __init__(self):
        self.mean_ = None
        self.scale_ = None
        self.n_features_in_ = 0

    def fit(self, X):
        X2 = _as_2d(X)
        n = len(X2)
        m = len(X2[0])
        self.n_features_in_ = m
        mean = [0.0] * m
        for r in X2:
            for j in range(m):
                mean[j] += r[j]
        mean = [v / n for v in mean]
        var = [0.0] * m
        for r in X2:
            for j in range(m):
                var[j] += (r[j] - mean[j]) ** 2
        std = [math.sqrt(v / n) for v in var]
        std = [s if s > 1e-12 else 1.0 for s in std]
        self.mean_ = mean
        self.scale_ = std
        return self

    def transform(self, X):
        if self.mean_ is None:
            raise ValueError('This StandardScaler instance is not fitted yet. Call fit first.')
        X2 = _as_2d(X)
        m = len(self.mean_)
        return [[(X2[i][j] - self.mean_[j]) / self.scale_[j] for j in range(m)] for i in range(len(X2))]

    def fit_transform(self, X):
        return self.fit(X).transform(X)

    def inverse_transform(self, X):
        if self.mean_ is None:
            raise ValueError('This StandardScaler instance is not fitted yet. Call fit first.')
        X2 = _as_2d(X)
        m = len(self.mean_)
        return [[X2[i][j] * self.scale_[j] + self.mean_[j] for j in range(m)] for i in range(len(X2))]


class MinMaxScaler:
    def __init__(self, feature_range=(0, 1)):
        self.feature_range = feature_range
        self.data_min_ = None
        self.data_max_ = None

    def fit(self, X):
        X2 = _as_2d(X)
        m = len(X2[0])
        self.data_min_ = [min(r[j] for r in X2) for j in range(m)]
        self.data_max_ = [max(r[j] for r in X2) for j in range(m)]
        return self

    def transform(self, X):
        if self.data_min_ is None:
            raise ValueError('This MinMaxScaler instance is not fitted yet. Call fit first.')
        lo, hi = self.feature_range[0], self.feature_range[1]
        X2 = _as_2d(X)
        m = len(self.data_min_)
        out = []
        for r in X2:
            row = []
            for j in range(m):
                span = self.data_max_[j] - self.data_min_[j]
                v = 0.0 if span == 0 else (r[j] - self.data_min_[j]) / span
                row.append(lo + v * (hi - lo))
            out.append(row)
        return out

    def fit_transform(self, X):
        return self.fit(X).transform(X)


# ---------- model_selection ----------
def train_test_split(*arrays, test_size=0.25, random_state=None, shuffle=True):
    rng = _RNG(random_state)
    arrays = [_tolist(a) for a in arrays]
    n = len(arrays[0])
    for a in arrays:
        if len(a) != n:
            raise ValueError('train_test_split: 各数组长度必须一致')
    idx = list(range(n))
    if shuffle:
        rng.shuffle(idx)
    ntest = max(1, int(round(n * (test_size if test_size < 1 else test_size / n)))) if n > 1 else 0
    test_idx = idx[:ntest]
    train_idx = idx[ntest:]
    out = []
    for a in arrays:
        out.append([a[i] for i in train_idx])
        out.append([a[i] for i in test_idx])
    return out


# ---------- metrics ----------
def accuracy_score(y_true, y_pred):
    t = _as_1d(y_true)
    p = _as_1d(y_pred)
    if len(t) != len(p):
        raise ValueError('accuracy_score: 长度不一致')
    c = sum(1 for i in range(len(t)) if t[i] == p[i])
    return c / len(t) if len(t) else 0.0


def mean_squared_error(y_true, y_pred):
    t = [float(v) for v in _as_1d(y_true)]
    p = [float(v) for v in _as_1d(y_pred)]
    return sum((t[i] - p[i]) ** 2 for i in range(len(t))) / len(t)


def mean_absolute_error(y_true, y_pred):
    t = [float(v) for v in _as_1d(y_true)]
    p = [float(v) for v in _as_1d(y_pred)]
    return sum(abs(t[i] - p[i]) for i in range(len(t))) / len(t)


def r2_score(y_true, y_pred):
    t = [float(v) for v in _as_1d(y_true)]
    p = [float(v) for v in _as_1d(y_pred)]
    mean = sum(t) / len(t)
    ss_res = sum((t[i] - p[i]) ** 2 for i in range(len(t)))
    ss_tot = sum((v - mean) ** 2 for v in t)
    if ss_tot == 0:
        return 1.0 if ss_res == 0 else 0.0
    return 1.0 - ss_res / ss_tot


def confusion_matrix(y_true, y_pred, labels=None):
    t = _as_1d(y_true)
    p = _as_1d(y_pred)
    if labels is None:
        labels = sorted(set(t) | set(p))
    idx = {}
    for i, lb in enumerate(labels):
        idx[lb] = i
    k = len(labels)
    mat = [[0] * k for _ in range(k)]
    for i in range(len(t)):
        if t[i] in idx and p[i] in idx:
            mat[idx[t[i]]][idx[p[i]]] += 1
    return mat


def _binary_counts(y_true, y_pred, pos_label=1):
    tp = fp = fn = tn = 0
    for i in range(len(y_true)):
        a = y_true[i] == pos_label
        b = y_pred[i] == pos_label
        if a and b:
            tp += 1
        elif (not a) and b:
            fp += 1
        elif a and (not b):
            fn += 1
        else:
            tn += 1
    return tp, fp, fn, tn


def precision_score(y_true, y_pred, pos_label=1):
    tp, fp, fn, tn = _binary_counts(_as_1d(y_true), _as_1d(y_pred), pos_label)
    return tp / (tp + fp) if (tp + fp) else 0.0


def recall_score(y_true, y_pred, pos_label=1):
    tp, fp, fn, tn = _binary_counts(_as_1d(y_true), _as_1d(y_pred), pos_label)
    return tp / (tp + fn) if (tp + fn) else 0.0


def f1_score(y_true, y_pred, pos_label=1):
    p = precision_score(y_true, y_pred, pos_label)
    r = recall_score(y_true, y_pred, pos_label)
    return 2 * p * r / (p + r) if (p + r) else 0.0


# ---------- neighbors ----------
class KNeighborsClassifier:
    def __init__(self, n_neighbors=5):
        self.n_neighbors = n_neighbors
        self._X = None
        self._y = None
        self.classes_ = None

    def fit(self, X, y):
        self._X = _as_2d(X)
        self._y = _as_1d(y)
        self.classes_ = sorted(set(self._y))
        return self

    def _check(self):
        if self._X is None:
            raise ValueError('This KNeighborsClassifier instance is not fitted yet. Call fit first.')

    def predict(self, X):
        self._check()
        X2 = _as_2d(X)
        k = min(self.n_neighbors, len(self._X))
        out = []
        for p in X2:
            dists = []
            for i in range(len(self._X)):
                d = sum((p[j] - self._X[i][j]) ** 2 for j in range(len(p)))
                dists.append((d, self._y[i]))
            dists.sort(key=lambda t: t[0])
            votes = {}
            for i in range(k):
                votes[dists[i][1]] = votes.get(dists[i][1], 0) + 1
            best = None
            bv = -1
            for lb in sorted(votes.keys()):
                if votes[lb] > bv:
                    bv = votes[lb]
                    best = lb
            out.append(best)
        return out

    def score(self, X, y):
        self._check()
        return accuracy_score(y, self.predict(X))


# ---------- tree (CART 分类树, gini) ----------
def _gini(rows_y):
    n = len(rows_y)
    if n == 0:
        return 0.0
    counts = {}
    for v in rows_y:
        counts[v] = counts.get(v, 0) + 1
    g = 1.0
    for c in counts.values():
        g -= (c / n) ** 2
    return g


class DecisionTreeClassifier:
    def __init__(self, max_depth=3, min_samples_split=2):
        self.max_depth = max_depth
        self.min_samples_split = min_samples_split
        self.tree_ = None
        self.classes_ = None
        self.n_features_ = 0

    def _best_split(self, X, y):
        n = len(y)
        m = len(X[0])
        base = _gini(y)
        best_gain, bf, bt = 1e-9, None, None
        for f in range(m):
            vals = sorted(set(X[i][f] for i in range(n)))
            for a, b in zip(vals, vals[1:]):
                thr = (a + b) / 2.0
                left = [y[i] for i in range(n) if X[i][f] <= thr]
                right = [y[i] for i in range(n) if X[i][f] > thr]
                if len(left) < self.min_samples_split or len(right) < self.min_samples_split:
                    continue
                if not left or not right:
                    continue
                pl = len(left) / n
                gain = base - pl * _gini(left) - (1 - pl) * _gini(right)
                if gain > best_gain:
                    best_gain, bf, bt = gain, f, thr
        return bf, bt, best_gain

    def _build(self, X, y, depth):
        counts = {}
        for v in y:
            counts[v] = counts.get(v, 0) + 1
        maj = None
        mc = -1
        for lb in sorted(counts.keys()):
            if counts[lb] > mc:
                mc = counts[lb]
                maj = lb
        if depth >= self.max_depth or len(set(y)) == 1 or len(y) < self.min_samples_split:
            return {'leaf': True, 'pred': maj}
        f, thr, gain = self._best_split(X, y)
        if f is None:
            return {'leaf': True, 'pred': maj}
        li = [i for i in range(len(y)) if X[i][f] <= thr]
        ri = [i for i in range(len(y)) if X[i][f] > thr]
        if not li or not ri:
            return {'leaf': True, 'pred': maj}
        return {
            'leaf': False,
            'feature': f,
            'threshold': thr,
            'left': self._build([X[i] for i in li], [y[i] for i in li], depth + 1),
            'right': self._build([X[i] for i in ri], [y[i] for i in ri], depth + 1),
        }

    def fit(self, X, y):
        X2 = _as_2d(X)
        y1 = _as_1d(y)
        self.classes_ = sorted(set(y1))
        self.n_features_ = len(X2[0])
        self.tree_ = self._build(X2, y1, 0)
        return self

    def _predict_one(self, row, node):
        self._check()
        while not node['leaf']:
            node = node['left'] if row[node['feature']] <= node['threshold'] else node['right']
        return node['pred']

    def _check(self):
        if self.tree_ is None:
            raise ValueError('This DecisionTreeClassifier instance is not fitted yet. Call fit first.')

    def predict(self, X):
        self._check()
        return [self._predict_one(r, self.tree_) for r in _as_2d(X)]

    def score(self, X, y):
        self._check()
        return accuracy_score(y, self.predict(X))


# ---------- pipeline (简化版: 顺序执行 fit/transform 与 fit/predict) ----------
class Pipeline:
    def __init__(self, steps):
        self.steps = steps

    def fit(self, X, y):
        cur = X
        n = len(self.steps)
        for i, (name, obj) in enumerate(self.steps):
            if i == n - 1:
                obj.fit(cur, y)
            else:
                cur = obj.fit_transform(cur)
        return self

    def predict(self, X):
        cur = X
        n = len(self.steps)
        for i, (name, obj) in enumerate(self.steps):
            if i == n - 1:
                return obj.predict(cur)
            cur = obj.transform(cur)
        return None

    def score(self, X, y):
        pred = self.predict(X)
        return accuracy_score(y, pred)
