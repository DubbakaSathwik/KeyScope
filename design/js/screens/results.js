// Results: rendered when v.isResults is truthy.
(function (KS) {
  const h = React.createElement, F = React.Fragment, I = KS.icons;
  KS.screens.Results = function (v) {
    return h(F, null,
      h("header", {className:"top"},
      h("button", {className:"brand d", onClick:v.goHome, "aria-label":"Keyscope home"},
        h(I.LogoMark30),
        h("span", null,
          "Keyscope")),
      h("button", {className:"t", onClick:v.goSetup},
        "Change key")),
      h("div", {className:"mid r", style:{maxWidth:"640px"}},
      h("h1", null,
        "Scan results"),
      h("p", {className:"q"},
        "Sample result for "+v.modelName),
      h("div", {className:"note"},
        h("b", null,
          "Reading this list"),
        h("p", {className:"q"},
          "Supported pages are open. Needs a paid plan means your current plan does not include it. Not yet verified means it has not been tried, to avoid cost.")),
      h("div", null,
        (v.caps || []).map((x, i) => h(F, { key: i },
            h("div", {className:"row r"},
            h("span", null,
              x.name),
            h("span", {className:"m"},
              x.status))))),
      h("button", {className:"b", onClick:v.openPages},
        "Open test pages"),
      h("div", {style:{display:"flex",justifyContent:"center",gap:"12px",flexWrap:"wrap"}},
        h("button", {className:"t", onClick:v.startScan},
          "Re-scan"),
        h("button", {className:"t", onClick:v.toggleAll},
          v.allLabel)))
    );
  };
})(window.KS);
