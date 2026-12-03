# scipy.py — mini-scipy: 数值积分/优化求根/线性代数/统计分布/特殊函数 (纯 Python 自研实现)
# API 对齐 scipy 核心: integrate.quad / optimize.minimize_scalar·golden·brentq
# / linalg.solve·det·inv·norm / stats.norm (冻结分布实例) / special.erf·gamma·gammaln
# 内部纯列表与 math 实现; numpy 数组经 _tolist 归一化后统一处理
import math


# ---------- 归一化 ----------
def _tolist(x):
    if x is None:
        return None
    if isinstance(x, list):
        return x
    if hasattr(x, 'tolist'):
        return x.tolist()
    return list(x)


def _mat(A):
    A = _tolist(A)
    out = []
    for row in A:
        if isinstance(row, list):
            out.append([float(v) for v in row])
        else:
            out.append([float(row)])
    return out


# ---------- special: erf / gamma / gammaln ----------
def _erf(x):
    # Abramowitz & Stegun 7.1.26 双段近似 (|err| < 7.5e-8 / 1.5e-7)
    ax = abs(x)
    if ax < 3.0:
        t = 1.0 / (1.0 + 0.3275911 * ax)
        y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * math.exp(-ax * ax)
        return y if x >= 0 else -y
    return 1.0 if x >= 0 else -1.0


def _gamma(x):
    # Lanczos 近似 (g=7, n=9)
    if x < 0.5:
        return math.pi / (math.sin(math.pi * x) * _gamma(1.0 - x))
    x -= 1.0
    g = [
        0.99999999999980993, 676.5203681218851, -1259.1392167224028,
        771.32342877765313, -176.61502916214059, 12.507343278686905,
        -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
    ]
    a = g[0]
    t = x + 7.5
    for i in range(1, 9):
        a += g[i] / (x + i)
    return math.sqrt(2.0 * math.pi) * math.pow(t, x + 0.5) * math.exp(-t) * a


def _gammaln(x):
    # x > 0: log|Γ(x)|; 含 Lanczos 常数
    if x <= 0:
        v = _gamma(x)
        return math.log(abs(v))
    x -= 1.0
    g = [
        0.99999999999980993, 676.5203681218851, -1259.1392167224028,
        771.32342877765313, -176.61502916214059, 12.507343278686905,
        -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
    ]
    a = g[0]
    t = x + 7.5
    for i in range(1, 9):
        a += g[i] / (x + i)
    return 0.5 * math.log(2.0 * math.pi) + (x + 0.5) * math.log(t) - t + math.log(a)


# ---------- integrate: 自适应 Simpson ----------
def quad(func, a, b, eps=1e-10):
    # 返回 (积分值, 误差估计) — 递归自适应 Simpson
    a = float(a)
    b = float(b)

    def simpson(fa, fm, fb, a_, b_):
        return (b_ - a_) / 6.0 * (fa + 4.0 * fm + fb)

    def adapt(a_, b_, fa, fm, fb, whole, depth):
        c = (a_ + b_) / 2.0
        fl = func((a_ + c) / 2.0)
        fr = func((c + b_) / 2.0)
        left = simpson(fa, fl, fm, a_, c)
        right = simpson(fm, fr, fb, c, b_)
        if depth > 50 or abs(left + right - whole) < 15.0 * eps:
            return left + right, (left + right - whole) / 15.0
        l1, e1 = adapt(a_, c, fa, fl, fm, left, depth + 1)
        l2, e2 = adapt(c, b, fm, fr, fb, right, depth + 1)
        return l1 + l2, e1 + e2

    if a == b:
        return 0.0, 0.0
    fa = func(a)
    fb = func(b)
    fm = func((a + b) / 2.0)
    whole = simpson(fa, fm, fb, a, b)
    val, err = adapt(a, b, fa, fm, fb, whole, 0)
    return val, abs(err)


# ---------- optimize ----------
def golden(func, brack=None, tol=1e-10):
    # 黄金分割一维极小化; brack=(a, b) 或默认以 0 附近搜索
    if brack is None:
        brack = (0.0, 1.0)
    a, b = float(brack[0]), float(brack[1])
    gr = 0.6180339887498949
    c = b - gr * (b - a)
    d = a + gr * (b - a)
    fc, fd = func(c), func(d)
    while abs(b - a) > tol * (abs(c) + abs(d) + 1e-9):
        if fc < fd:
            b, d, fd = d, c, fc
            c = b - gr * (b - a)
            fc = func(c)
        else:
            a, c, fc = c, d, fd
            d = a + gr * (b - a)
            fd = func(d)
    x = (a + b) / 2.0
    return x, func(x)


def _expand_bracket(func, x0, h):
    # 数值经典 (Numerical Recipes): 黄金比外扩直至三点 a<b<c 且 f(b) 同时低于两端
    g = 1.6180339887498949
    a, b = x0 - h, x0 + h
    fa, fb = func(a), func(b)
    if fa < fb:
        a, b, fa, fb = b, a, fb, fa
    for _ in range(90):
        c = b + g * (b - a)
        fc = func(c)
        if fb <= fa and fb <= fc:
            return (a, c) if a < c else (c, a)
        a, fa = b, fb
        b, fb = c, fc
    return (a - h, b + h)


def minimize_scalar(func, bounds=None, method='golden'):
    if bounds is not None:
        return golden(func, bounds)
    # 无界: 下坡扩张括住极小值再黄金分割
    brack = _expand_bracket(func, 1.0, 0.5)
    return golden(func, brack)


def brentq(func, a, b, xtol=1e-12):
    # 带符号变化的区间求根 (二分 + 割线加速)
    a = float(a)
    b = float(b)
    fa, fb = func(a), func(b)
    if fa * fb > 0:
        raise ValueError('f(a) 与 f(b) 必须异号 (got ' + str(fa) + ', ' + str(fb) + ')')
    c, fc = a, fa
    for _ in range(200):
        if abs(b - a) < xtol:
            break
        # 割线/逆二次插值安全步, 否则二分
        m = (a + b) / 2.0
        if fa != fc and fb != fc:
            # 逆二次插值
            l0 = (a * fb * fc) / ((fa - fb) * (fa - fc))
            l1 = (b * fa * fc) / ((fb - fa) * (fb - fc))
            l2 = (c * fa * fb) / ((fc - fa) * (fc - fb))
            x = l0 + l1 + l2
        else:
            x = m
        if x < min(a, b) or x > max(a, b) or abs(x - b) >= abs(b - a) / 2.0:
            x = m
        fx = func(x)
        if fa * fx < 0:
            b, fb = x, fx
        else:
            a, fa = x, fx
        c, fc = a, fa
    return (a + b) / 2.0


# ---------- linalg ----------
def _lu_copy(A):
    return [list(r) for r in _mat(A)]


def solve(A, b):
    # 高斯消元 + 部分主元; A 为方阵
    A = _lu_copy(A)
    b = [float(v) for v in _tolist(b)]
    n = len(A)
    for col in range(n):
        p = col
        for r in range(col + 1, n):
            if abs(A[r][col]) > abs(A[p][col]):
                p = r
        if abs(A[p][col]) < 1e-14:
            raise ValueError('矩阵奇异, 无法求解')
        A[col], A[p] = A[p], A[col]
        b[col], b[p] = b[p], b[col]
        for r in range(col + 1, n):
            fac = A[r][col] / A[col][col]
            for c in range(col, n):
                A[r][c] -= fac * A[col][c]
            b[r] -= fac * b[col]
    x = [0.0] * n
    for i in range(n - 1, -1, -1):
        s = b[i]
        for j in range(i + 1, n):
            s -= A[i][j] * x[j]
        x[i] = s / A[i][i]
    return x


def det(A):
    A = _lu_copy(A)
    n = len(A)
    sign = 1.0
    for col in range(n):
        p = col
        for r in range(col + 1, n):
            if abs(A[r][col]) > abs(A[p][col]):
                p = r
        if abs(A[p][col]) < 1e-14:
            return 0.0
        if p != col:
            A[col], A[p] = A[p], A[col]
            sign = -sign
        for r in range(col + 1, n):
            fac = A[r][col] / A[col][col]
            for c in range(col, n):
                A[r][c] -= fac * A[col][c]
    d = sign
    for i in range(n):
        d *= A[i][i]
    return d


def inv(A):
    A = _lu_copy(A)
    n = len(A)
    # 增广 [A | I] 高斯-约当
    for i in range(n):
        for j in range(n):
            if j == i:
                A[i].append(1.0)
            else:
                A[i].append(0.0)
    for col in range(n):
        p = col
        for r in range(col + 1, n):
            if abs(A[r][col]) > abs(A[p][col]):
                p = r
        if abs(A[p][col]) < 1e-14:
            raise ValueError('矩阵奇异, 不可逆')
        A[col], A[p] = A[p], A[col]
        piv = A[col][col]
        for c in range(col, 2 * n):
            A[col][c] /= piv
        for r in range(n):
            if r != col and A[r][col] != 0.0:
                fac = A[r][col]
                for c in range(col, 2 * n):
                    A[r][c] -= fac * A[col][c]
    out = []
    for i in range(n):
        out.append(A[i][n:])
    return out


def lin_norm(x, ord=2):
    x = [float(v) for v in _tolist(x)]
    if ord == 1:
        return sum(abs(v) for v in x)
    if ord == float('inf'):
        return max(abs(v) for v in x)
    return math.sqrt(sum(v * v for v in x))


# ---------- stats: 正态分布 (冻结实例) ----------
class _NormDist:
    def __init__(self, loc=0.0, scale=1.0):
        if scale <= 0:
            raise ValueError('scale 必须为正')
        self.loc = float(loc)
        self.scale = float(scale)

    def pdf(self, x):
        z = (x - self.loc) / self.scale
        return math.exp(-0.5 * z * z) / (self.scale * math.sqrt(2.0 * math.pi))

    def cdf(self, x):
        z = (x - self.loc) / (self.scale * math.sqrt(2.0))
        return 0.5 * (1.0 + _erf(z))

    def ppf(self, p):
        # Acklam 逆正态近似 + 一步牛顿精化
        if p <= 0.0 or p >= 1.0:
            raise ValueError('p 必须在 (0, 1) 开区间')
        a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00]
        b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01]
        c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00]
        d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00]
        plow = 0.02425
        if p < plow:
            q = math.sqrt(-2.0 * math.log(p))
            x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)
        elif p <= 1.0 - plow:
            q = p - 0.5
            r = q * q
            x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1.0)
        else:
            q = math.sqrt(-2.0 * math.log(1.0 - p))
            x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0)
        # 牛顿一步: x' = x - (Φ(x)-p)/φ(x)
        e = 0.5 * (1.0 + _erf(x / math.sqrt(2.0))) - p
        g = math.exp(-0.5 * x * x) / math.sqrt(2.0 * math.pi)
        if g != 0:
            x = x - e / g
        return self.loc + self.scale * x

    def mean(self):
        return self.loc

    def std(self):
        return self.scale

    def var(self):
        return self.scale * self.scale

    def interval(self, conf):
        # 置信区间 (双侧)
        alpha = (1.0 - conf) / 2.0
        return self.ppf(alpha), self.ppf(1.0 - alpha)


def make_norm(loc=0.0, scale=1.0):
    return _NormDist(loc, scale)


# 默认标准正态 (冻结实例, norm.cdf(1.96) 直接可用)
norm = _NormDist(0.0, 1.0)


# ---------- 公开别名 (VPI 子模块导出契约) ----------
erf = _erf
gamma = _gamma
gammaln = _gammaln
