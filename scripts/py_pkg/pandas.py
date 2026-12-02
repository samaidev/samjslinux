# pandas.py — mini-pandas: DataFrame/Series 表格数据 (纯 Python 自研实现)
# API 对齐 pandas 核心: DataFrame(dict/list) / 列选择 / head / mean/sum/min/max / describe / to_dict
import math

class Series:
    def __init__(self, data, name=''):
        self.data = [v for v in data]
        self.name = name
    def __len__(self):
        return len(self.data)
    def mean(self):
        vals = self._numeric()
        if len(vals) == 0:
            return None
        s = 0.0
        for v in vals:
            s = s + v
        return s / len(vals)
    def sum(self):
        vals = self._numeric()
        s = 0.0
        for v in vals:
            s = s + v
        return s
    def min(self):
        vals = self._numeric()
        if len(vals) == 0:
            return None
        m = vals[0]
        for v in vals:
            if v < m:
                m = v
        return m
    def max(self):
        vals = self._numeric()
        if len(vals) == 0:
            return None
        m = vals[0]
        for v in vals:
            if v > m:
                m = v
        return m
    def _numeric(self):
        vals = []
        for v in self.data:
            if isinstance(v, int) or isinstance(v, float):
                vals.append(v * 1.0)
        return vals
    def tolist(self):
        return [v for v in self.data]
    def __getitem__(self, i):
        return self.data[i]
    def __repr__(self):
        return 'Series(name=' + str(self.name) + ', data=' + str(self.data) + ')'
    def __str__(self):
        lines = []
        for i in range(len(self.data)):
            lines.append(str(i) + '    ' + str(self.data[i]))
        lines.append('Name: ' + str(self.name) + ', Length: ' + str(len(self.data)))
        return '\n'.join(lines)

class DataFrame:
    def __init__(self, data=None):
        self._cols = {}
        self.columns = []
        self._n = 0
        if data is None:
            return
        if isinstance(data, dict):
            for k in data.keys():
                self.columns.append(k)
            for k in self.columns:
                vals = []
                for v in data.get(k):
                    vals.append(v)
                self._cols[k] = vals
                if len(vals) > self._n:
                    self._n = len(vals)
        elif isinstance(data, list):
            # list of dicts
            keys = {}
            for row in data:
                for k in row.keys():
                    keys[k] = True
            self.columns = list(keys.keys())
            for k in self.columns:
                self._cols[k] = [None for _ in data]
            for i in range(len(data)):
                row = data[i]
                for k in row.keys():
                    self._cols[k][i] = row.get(k)
            self._n = len(data)
        else:
            raise TypeError('DataFrame 仅支持 dict 或 list[dict] 构造')

    def __len__(self):
        return self._n

    def __getitem__(self, key):
        if isinstance(key, str):
            if key not in self._cols:
                raise KeyError(key)
            return Series(self._cols[key], key)
        if isinstance(key, list):
            sub = {}
            for k in key:
                if k not in self._cols:
                    raise KeyError(k)
                sub[k] = [v for v in self._cols[k]]
            return DataFrame(sub)
        raise TypeError('DataFrame[] 仅支持列名或列名列表')

    def head(self, n=5):
        sub = {}
        m = n
        if m > self._n:
            m = self._n
        for k in self.columns:
            sub[k] = [self._cols[k][i] for i in range(m)]
        return DataFrame(sub)

    def shape(self):
        return (self._n, len(self.columns))

    def mean(self):
        d = {}
        for k in self.columns:
            s = Series(self._cols[k], k)
            mv = s.mean()
            if mv is not None:
                d[k] = mv
        return d

    def sum(self):
        d = {}
        for k in self.columns:
            s = Series(self._cols[k], k)
            if len(s._numeric()) > 0:
                d[k] = s.sum()
        return d

    def min(self):
        d = {}
        for k in self.columns:
            s = Series(self._cols[k], k)
            mv = s.min()
            if mv is not None:
                d[k] = mv
        return d

    def max(self):
        d = {}
        for k in self.columns:
            s = Series(self._cols[k], k)
            mv = s.max()
            if mv is not None:
                d[k] = mv
        return d

    def describe(self):
        lines = []
        numeric = []
        for k in self.columns:
            s = Series(self._cols[k], k)
            if len(s._numeric()) > 0:
                numeric.append(k)
        if len(numeric) == 0:
            return 'Empty DataFrame (no numeric columns)'
        hdr = '       ' + '  '.join(numeric)
        lines.append(hdr)
        cnt = ['count']
        for k in numeric:
            cnt.append(str(len(Series(self._cols[k], k)._numeric())))
        lines.append('  '.join(cnt))
        s = self.mean()
        row = ['mean']
        for k in numeric:
            row.append(_f2(s.get(k)))
        lines.append('  '.join(row))
        s2 = self.min()
        row = ['min']
        for k in numeric:
            row.append(_f2(s2.get(k)))
        lines.append('  '.join(row))
        s3 = self.max()
        row = ['max']
        for k in numeric:
            row.append(_f2(s3.get(k)))
        lines.append('  '.join(row))
        return '\n'.join(lines)

    def to_dict(self):
        d = {}
        for k in self.columns:
            d[k] = [v for v in self._cols[k]]
        return d

    def add_column(self, name, values):
        if len(values) != self._n:
            raise ValueError('列长度不匹配: ' + str(len(values)) + ' != ' + str(self._n))
        if name not in self._cols:
            self.columns.append(name)
        self._cols[name] = [v for v in values]
        return None

    def __repr__(self):
        return self.__str__()

    def __str__(self):
        if len(self.columns) == 0:
            return 'Empty DataFrame'
        widths = {}
        for k in self.columns:
            w = len(str(k))
            for v in self._cols[k]:
                s = str(v)
                if len(s) > w:
                    w = len(s)
            widths[k] = w
        m = self._n
        if m > 10:
            m = 10
        lines = []
        hdr = []
        for k in self.columns:
            hdr.append(_padr(str(k), widths[k]))
        lines.append('  '.join(hdr))
        for i in range(m):
            row = []
            for k in self.columns:
                row.append(_padr(str(self._cols[k][i]), widths[k]))
            lines.append('  '.join(row))
        if self._n > 10:
            lines.append('... (' + str(self._n) + ' rows)')
        return '\n'.join(lines)

def _padr(s, w):
    out = str(s)
    while len(out) < w:
        out = out + ' '
    return out

def _f2(v):
    if v is None:
        return 'nan'
    if isinstance(v, int):
        return str(v)
    return '%.6f' % v

def concat(dfs):
    if len(dfs) == 0:
        return DataFrame()
    cols = dfs[0].columns
    d = {}
    for k in cols:
        d[k] = []
    for df in dfs:
        for k in cols:
            if k in df._cols:
                d[k] = d[k] + df._cols[k]
            else:
                d[k] = d[k] + [None for _ in range(df._n)]
    return DataFrame(d)

__version__ = '2.2.0-mini'
