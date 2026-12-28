import { Component } from 'react';
import Icon from './Icon.jsx';

/** Um erro inesperado na tela oferece a volta ao início, sem recarregar o programa. */
export default class Crash extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="fatal" role="alert">
        <Icon name="risk" size={56} />
        <h1>Algo deu errado nesta tela</h1>
        <p>Seus lugares e configurações continuam salvos.</p>
        <button type="button" className="btn btn--primary" onClick={() => this.setState({ failed: false })}>Voltar ao início</button>
      </main>
    );
  }
}
