// Login: rendered when v.isLogin is truthy.
(function (KS) {
  const h = React.createElement, F = React.Fragment, I = KS.icons;
  KS.screens.Login = function (v) {
    return h(F, null,
      h("header", {className:"top"},
      h("button", {className:"brand d", onClick:v.goHome, "aria-label":"Keyscope home"},
        h(I.LogoMark30),
        h("span", null,
          "Keyscope"))),
      h("div", {className:"mid r", style:{textAlign:"center",alignItems:"center"}},
      h(I.LogoMarkAnimated64),
      h("h1", null,
        "Welcome."),
      h("p", {className:"q"},
        "Sign in to start testing."),
      h("button", {className:"b", style:{width:"100%"}, onClick:v.signIn},
        "Continue with Google"),
      h("p", {className:"m q"},
        "Demo sign-in. Clerk is connected when the app is built."),
      h("div", {className:"note", style:{textAlign:"left",width:"100%"}},
        h("b", null,
          "Why sign in?"),
        h("p", {className:"q"},
          "It keeps the judge key from being misused and lets the app set a fair daily limit.")))
    );
  };
})(window.KS);
