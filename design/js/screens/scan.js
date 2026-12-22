// Scan: rendered when v.isScan is truthy.
(function (KS) {
  const h = React.createElement, F = React.Fragment, I = KS.icons;
  KS.screens.Scan = function (v) {
    return h(F, null,
      h("div", {className:"mid r", style:{paddingTop:"140px",alignItems:"center",textAlign:"center"}},
      h(I.LogoMarkAnimated72),
      h("h2", null,
        "Scanning your model"),
      h("p", {className:"q"},
        v.scanStep),
      h("p", {className:"q"},
        "A scan finds what the model accepts and returns, so only useful pages open."),
      h("div", {className:"bar", style:{width:"100%"}},
        h("i", {style:{width:v.pct}})),
      h("button", {className:"t", onClick:v.goSetup},
        "Cancel"))
    );
  };
})(window.KS);
