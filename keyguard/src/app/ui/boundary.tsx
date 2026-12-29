import { Component, type ReactNode } from 'react';
import { Button, Logo } from './kit';

/** Dernier filet : sans lui, une erreur d'affichage laisse une page blanche. Ne montre que le type d'erreur, jamais son contenu. */
export class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? e.name : 'Erreur' }; }
  render() {
    if (!this.state.error) return this.props.children;
    return <Stop title="KEYGUARD s’est arrêté"><p className="lead">L’affichage a rencontré un problème. Ce qui était enregistré dans votre coffre n’a pas bougé, et une rotation interrompue reprend à l’ouverture.</p>
      <Button kind="primary" onClick={() => location.reload()}>Recharger</Button><p className="fine">Détail technique : {this.state.error}, version {__VERSION__}.</p></Stop>;
  }
}

export const Stop = ({ title, children }: { title: string; children: ReactNode }) =>
  <main className="entry"><div className="entry-in"><div className="brand"><Logo size={34} /><b>KEYGUARD</b></div><div className="stack" role="alert"><h1>{title}</h1>{children}</div></div></main>;
