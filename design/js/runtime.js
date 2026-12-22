// Tiny host for the prototype logic. Replace with your framework of choice when building the product.
window.KS = { screens: {}, icons: {} };
KS.DCLogic = class {
  constructor(props) { this.props = props || {}; this.state = {}; this._render = () => {}; }
  setState(patch) { this.state = Object.assign({}, this.state, patch); this._render(); }
};
