"""Persistence, Ridge and MLP model definitions, copied unchanged from run_sklearn_models.py
(that script runs its tuning on import, so the classes are repeated here for reuse)."""
import numpy as np
from sklearn.linear_model import Ridge
from sklearn.neural_network import MLPRegressor

from task2_starter import SENSORS, HORIZON

SEED = 0


# ---------------------------------------------------------------- models
class Persistence:
    """Reference only: the next 30 s equal the last observed value."""
    def fit(self, X, y): return self
    def predict(self, X): return np.repeat(X[:, -1:, :], HORIZON, axis=1)


class FlatForecaster:
    """Wraps a scikit-learn regressor: flattened (down-sampled) history -> 30 x 11 future.
    relative=True: inputs and targets are taken relative to the last observed value
    (the model learns the *change*, which is robust to level differences between runs)."""
    def __init__(self, make_model, step=1, relative=True):
        self.make_model, self.step, self.relative = make_model, step, relative

    def _features(self, X):
        last = X[:, -1:, :]
        Z = X - last if self.relative else X
        Z = Z[:, ::-1][:, ::self.step][:, ::-1]          # keep the last reading, then every step-th
        feats = Z.reshape(len(X), -1)
        if self.relative:                                 # keep the current level as information
            feats = np.hstack([feats, last[:, 0, :]])
        return feats

    def fit(self, X, y):
        target = (y - X[:, -1:, :]) if self.relative else y
        self.model = self.make_model().fit(self._features(X), target.reshape(len(X), -1))
        return self

    def predict(self, X):
        out = self.model.predict(self._features(X)).reshape(len(X), HORIZON, len(SENSORS))
        return out + X[:, -1:, :] if self.relative else out


def ridge(alpha, step, relative):
    return FlatForecaster(lambda: Ridge(alpha=alpha), step, relative)


def mlp(hidden, alpha, step, relative=True, seed=SEED):
    return FlatForecaster(lambda: MLPRegressor(hidden_layer_sizes=hidden, alpha=alpha, learning_rate_init=1e-3,
                                               max_iter=2000, early_stopping=True, validation_fraction=0.15,
                                               n_iter_no_change=30, random_state=seed), step, relative)


