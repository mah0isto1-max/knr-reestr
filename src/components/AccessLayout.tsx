import { OutpostScene } from './OutpostScene';
import { KnrBoxLogo } from './Icons';
import { ThemePicker } from './ThemePicker';

export function AccessLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="access">
      <div className="outpost">
        <OutpostScene />
        <div className="brand">
          <KnrBoxLogo className="size-10" /> КНР Реестр
        </div>
        <div className="outpost-title">
          <div className="eyebrow">Командный центр</div>
          Картонная
          <br />
          Народная Республика
        </div>
      </div>
      <div className="access-side">
        <ThemePicker expanded />
        <div className="access-content">{children}</div>
      </div>
    </main>
  );
}
