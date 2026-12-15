import numpy as np

from fantasy_projection.aging import IDENTITY, AgeCurve, fit_age_curve, keep_age_curve


def test_identity_and_fit_recovers_a_curve():
    assert IDENTITY.multiplier(np.array([20.0, 30.0])).tolist() == [1.0, 1.0]
    rng = np.random.default_rng(0)
    age = rng.uniform(19, 34, 5000)
    true = AgeCurve(b1=-0.01, b2=-0.002)
    projected = rng.uniform(50, 110, 5000)
    actual = projected * true.multiplier(age) * np.exp(rng.normal(0, 0.1, 5000))
    fitted = fit_age_curve(age, projected, actual, np.ones(5000))
    assert abs(fitted.b1 - true.b1) < 0.004 and abs(fitted.b2 - true.b2) < 0.0008
    assert keep_age_curve(fitted, age, projected, actual)
    assert not keep_age_curve(fitted, age, projected, projected)   # no age effect: the curve only adds error
