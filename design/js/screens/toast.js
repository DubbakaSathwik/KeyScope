// Toast: rendered when v.toast is truthy.
(function (KS) {
  const h = React.createElement, F = React.Fragment, I = KS.icons;
  KS.screens.Toast = function (v) {
    return h(F, null,
      h("div", {className:"toast r", role:"status"},
      v.toast)
    );
  };
})(window.KS);
