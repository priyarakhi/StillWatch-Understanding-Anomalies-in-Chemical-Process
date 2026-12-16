"""LSTM and TCN forecasters (PyTorch) with the same interface as the scikit-learn models.

Same input convention as run_sklearn_models.FlatForecaster:
  * history down-sampled with `step` (the last reading is always kept),
  * relative=True: the sequence is taken relative to the last observed value and the
    model predicts the 30 x 11 *change* from that value; the last level (11 values)
    is given to the output head as extra input.
Input channels are standardised with statistics of the training windows passed to fit().
Loss: MSE in scaled units (as Ridge / MLP). Adam, fixed number of epochs (the epoch count
is a hyperparameter chosen by blocked validation, see run_torch_models.py).
"""
import numpy as np
import torch
from torch import nn

from task2_starter import SENSORS, HORIZON

N_S = len(SENSORS)
import os
torch.set_num_threads(int(os.environ.get("TORCH_THREADS", min(8, os.cpu_count() or 2))))
# weight decay drives many weights towards 0; denormal floats make CPU training ~7x slower.
# Flushing them to zero changes values only below ~1e-38.
torch.set_flush_denormal(True)


def downsample(X, step):
    """Keep the last reading, then every step-th one before it (same as FlatForecaster)."""
    return X[:, ::-1][:, ::step][:, ::-1].copy()


class LSTMNet(nn.Module):
    def __init__(self, hidden, layers, dropout):
        super().__init__()
        self.rnn = nn.LSTM(N_S, hidden, num_layers=layers, batch_first=True,
                           dropout=dropout if layers > 1 else 0.0)
        self.drop = nn.Dropout(dropout)
        self.head = nn.Linear(hidden + N_S, HORIZON * N_S)

    def forward(self, seq, level):
        out, _ = self.rnn(seq)
        h = self.drop(out[:, -1])
        return self.head(torch.cat([h, level], 1)).view(-1, HORIZON, N_S)


class CausalBlock(nn.Module):
    """Residual block: 2 dilated causal convolutions (Bai et al. 2018 style, without weight norm)."""
    def __init__(self, c_in, c_out, k, dil, dropout):
        super().__init__()
        self.pad = (k - 1) * dil
        self.c1 = nn.Conv1d(c_in, c_out, k, dilation=dil)
        self.c2 = nn.Conv1d(c_out, c_out, k, dilation=dil)
        self.act, self.drop = nn.ReLU(), nn.Dropout(dropout)
        self.skip = nn.Conv1d(c_in, c_out, 1) if c_in != c_out else nn.Identity()

    def forward(self, x):
        h = self.drop(self.act(self.c1(nn.functional.pad(x, (self.pad, 0)))))
        h = self.drop(self.act(self.c2(nn.functional.pad(h, (self.pad, 0)))))
        return self.act(h + self.skip(x))


class TCNNet(nn.Module):
    def __init__(self, seq_len, channels, kernel, dropout):
        super().__init__()
        # add levels with dilation 1, 2, 4, ... until the receptive field covers the whole input
        blocks, c_in, dil, rf = [], N_S, 1, 1
        while rf < seq_len:
            blocks.append(CausalBlock(c_in, channels, kernel, dil, dropout))
            rf += 2 * (kernel - 1) * dil
            c_in, dil = channels, dil * 2
        self.tcn = nn.Sequential(*blocks)
        self.receptive_field, self.levels = rf, len(blocks)
        self.head = nn.Linear(channels + N_S, HORIZON * N_S)

    def forward(self, seq, level):
        h = self.tcn(seq.transpose(1, 2))[:, :, -1]
        return self.head(torch.cat([h, level], 1)).view(-1, HORIZON, N_S)


class LinearNet(nn.Module):
    """Linear forecast from the flattened (relative, standardised) history and the last level."""
    def __init__(self, seq_len):
        super().__init__()
        self.lin = nn.Linear(seq_len * N_S + N_S, HORIZON * N_S)

    def forward(self, seq, level):
        return self.lin(torch.cat([seq.flatten(1), level], 1)).view(-1, HORIZON, N_S)


class LSTMLinNet(nn.Module):
    """LSTM plus a linear shortcut: the LSTM output is added to a linear forecast."""
    def __init__(self, seq_len, hidden, layers, dropout):
        super().__init__()
        self.lstm = LSTMNet(hidden, layers, dropout)
        self.lin = LinearNet(seq_len)

    def forward(self, seq, level):
        return self.lin(seq, level) + self.lstm(seq, level)


class TorchForecaster:
    def __init__(self, arch, step=5, lr=1e-3, weight_decay=1e-4, epochs=100, batch=32, seed=0, loss="mse", **net_kw):
        self.arch, self.step, self.lr, self.wd = arch, step, lr, weight_decay
        self.epochs, self.batch, self.seed, self.net_kw = epochs, batch, seed, net_kw
        self.loss = nn.functional.l1_loss if loss == "l1" else nn.functional.mse_loss

    # ---- data conversion
    def _inputs(self, X):
        last = X[:, -1, :]
        seq = downsample(X - X[:, -1:, :], self.step)
        seq = (seq - self.mu) / self.sd
        return (torch.tensor(seq, dtype=torch.float32), torch.tensor(last, dtype=torch.float32))

    def _build(self, seq_len):
        torch.manual_seed(self.seed)
        if self.arch == "LSTM":
            return LSTMNet(**self.net_kw)
        if self.arch == "LIN":
            return LinearNet(seq_len)
        if self.arch == "LSTM_LIN":
            return LSTMLinNet(seq_len, **self.net_kw)
        return TCNNet(seq_len, **self.net_kw)

    # ---- training; optional callback(epoch, model) for validation curves
    def fit(self, X, y, callback=None):
        rel = downsample(X - X[:, -1:, :], self.step)
        self.mu = rel.mean(axis=(0, 1)); self.sd = rel.std(axis=(0, 1)) + 1e-6
        seq, lev = self._inputs(X)
        tgt = torch.tensor(y - X[:, -1:, :], dtype=torch.float32)
        self.net = self._build(seq.shape[1])
        opt = torch.optim.Adam(self.net.parameters(), lr=self.lr, weight_decay=self.wd)
        gen = torch.Generator().manual_seed(self.seed)
        n = len(X)
        for ep in range(1, self.epochs + 1):
            self.net.train()
            for idx in torch.randperm(n, generator=gen).split(self.batch):
                opt.zero_grad()
                loss = self.loss(self.net(seq[idx], lev[idx]), tgt[idx])
                loss.backward(); opt.step()
            if callback is not None:
                callback(ep, self)
        return self

    @torch.no_grad()
    def predict(self, X):
        self.net.eval()
        seq, lev = self._inputs(X)
        return self.net(seq, lev).numpy().astype(np.float64) + X[:, -1:, :]
