// Terms: rendered when v.isTerms is truthy.
(function (KS) {
  const h = React.createElement, F = React.Fragment, I = KS.icons;
  KS.screens.Terms = function (v) {
    return h(F, null,
      h("header", {className:"top"},
      h("button", {className:"brand d", onClick:v.goHome, "aria-label":"Keyscope home"},
        h(I.LogoMark30),
        h("span", null,
          "Keyscope"))),
      h("div", {className:"mid r"},
      h("h1", null,
        "Before you begin."),
      h("p", {className:"q"},
        "A short, plain summary of what you agree to. Please read it once."),
      h("div", {className:"c"},
        h("p", null,
          "You test your own keys at your own risk."),
        h("p", {style:{marginTop:"10px"}},
          "Keys are not saved or logged. Some calls pass through our server."),
        h("p", {style:{marginTop:"10px"}},
          "Provider charges on your key are yours."),
        h("p", {style:{marginTop:"10px"}},
          "Only test keys that you own or have permission to use."),
        h("p", {style:{marginTop:"10px"}},
          "Judge scores are guidance, not a guarantee.")),
      h("label", {style:{display:"flex",gap:"10px",alignItems:"center",minHeight:"44px"}},
        h("input", {type:"checkbox", checked:v.agreed, onChange:v.toggleAgree, style:{accentColor:"#0A0A0A",width:"18px",height:"18px"}}),
        "I understand and accept."),
      h("button", {className:"b", disabled:v.notAgreed, onClick:v.goSetup},
        "Continue"))
    );
  };
})(window.KS);
