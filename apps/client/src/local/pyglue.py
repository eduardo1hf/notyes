# Ponte entre o jogo e a estratégia em Python do jogador.
# O script do jogador define decidir(eu, outro, memoria) e devolve "cooperar", "trair" ou "recusar".
import sys
from types import SimpleNamespace

_LIMITE = 20000  # eventos de execução por decisão (protege contra laços infinitos)


class TempoEsgotado(Exception):
    pass


def _com_limite(fn, *args):
    n = [0]

    def tr(frame, ev, arg):
        n[0] += 1
        if n[0] > _LIMITE:
            raise TempoEsgotado("a decisão demorou demais (laço infinito?)")
        return tr

    sys.settrace(tr)
    try:
        return fn(*args)
    finally:
        sys.settrace(None)


_decidir = None


def _compilar(codigo):
    global _decidir
    ns = {"__name__": "estrategia"}
    _com_limite(exec, compile(codigo, "estrategia.py", "exec"), ns)
    f = ns.get("decidir")
    if not callable(f):
        raise ValueError("defina a função decidir(eu, outro, memoria)")
    _decidir = f
    return True


_RESP = {
    "cooperar": "cooperate", "coopera": "cooperate", "c": "cooperate", "cooperate": "cooperate",
    "trair": "defect", "trai": "defect", "t": "defect", "d": "defect", "defect": "defect",
    "recusar": "refuse", "recusa": "refuse", "r": "refuse", "refuse": "refuse",
}


def _chamar(eu_riq, eu_al, ou_riq, ou_al, aliado, n, coop, trai, recusas, ult_dele, minha_ult, hist, saldo):
    if _decidir is None:
        return None
    eu = SimpleNamespace(riqueza=eu_riq, tem_alianca=bool(eu_al))
    outro = SimpleNamespace(riqueza=ou_riq, tem_alianca=bool(ou_al), aliado=bool(aliado))
    memoria = SimpleNamespace(
        conhece=n + recusas > 0, negociacoes=n, cooperou=coop, traiu=trai, recusou=recusas,
        ultima_dele=ult_dele, minha_ultima=minha_ult, historico=hist, saldo=saldo,
    )
    r = _com_limite(_decidir, eu, outro, memoria)
    if r is True:
        return "cooperate"
    if r is False:
        return "defect"
    if isinstance(r, str) and r.strip().lower() in _RESP:
        return _RESP[r.strip().lower()]
    raise ValueError("decidir deve devolver 'cooperar', 'trair' ou 'recusar' (veio %r)" % (r,))
