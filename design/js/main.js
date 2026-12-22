(function (KS) {
  const h = React.createElement;
  class App extends React.Component {
    constructor(p) { super(p); this.logic = new KS.Component(p); this.logic._render = () => this.forceUpdate(); }
    componentWillUnmount() { this.logic.componentWillUnmount(); }
    render() {
      const v = this.logic.renderVals();
      return h('div', { className: 'app' },
        v.toast ? KS.screens.Toast(v) : null,
        v.isLanding ? KS.screens.Landing(v) : null,
        v.isLogin ? KS.screens.Login(v) : null,
        v.isTerms ? KS.screens.Terms(v) : null,
        v.isSetup ? KS.screens.Setup(v) : null,
        v.isScan ? KS.screens.Scan(v) : null,
        v.isResults ? KS.screens.Results(v) : null,
        v.isWork ? KS.screens.Workspace(v) : null);
    }
  }
  ReactDOM.createRoot(document.getElementById('root')).render(h(App));
})(window.KS);
