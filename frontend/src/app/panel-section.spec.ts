import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PanelSection, readCollapsed, writeCollapsed } from './panel-section';

@Component({
  imports: [PanelSection],
  template: `<app-panel-section key="capacity" title="Capacity">
    <input [value]="text()" />
  </app-panel-section>`,
})
class Host {
  readonly text = signal('');
}

describe('panel storage', () => {
  beforeEach(() => localStorage.clear());

  it('remembers collapsed panels and forgets expanded ones', () => {
    writeCollapsed('capacity', true);
    writeCollapsed('activity', true);
    writeCollapsed('capacity', false);

    expect(readCollapsed()).toEqual({ activity: true });
    expect(localStorage.getItem('ctfhub.panels')).toBe('{"activity":true}');
  });

  it('treats unreadable storage as nothing collapsed', () => {
    for (const stored of ['not json', 'null', '7', '{"capacity":"yes"}']) {
      localStorage.setItem('ctfhub.panels', stored);

      expect(readCollapsed()).toEqual({});
    }
  });
});

describe('PanelSection', () => {
  const render = () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      el,
      section: el.querySelector('app-panel-section')!,
      button: el.querySelector('button')!,
      content: el.querySelector<HTMLElement>('#panel-capacity-content')!,
      click: () => {
        el.querySelector('button')!.click();
        fixture.detectChanges();
      },
    };
  };

  beforeEach(() => localStorage.clear());

  it('starts expanded, without a second heading or a tooltip', () => {
    const { el, section, button, content } = render();

    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe(content.id);
    expect(button.getAttribute('aria-label')).toBe('Collapse Capacity');
    expect(content.hidden).toBe(false);
    expect(el.querySelector('h2')).toBeNull();
    expect(section.id).toBe('panel-capacity');
    expect(section.hasAttribute('title')).toBe(false);
  });

  it('hides the content without destroying it, and shows the title meanwhile', () => {
    const { el, button, content, click } = render();
    const field = el.querySelector('input')!;
    field.value = 'typed';

    click();

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('Expand Capacity');
    expect(content.hidden).toBe(true);
    expect(el.querySelector('h2')?.textContent).toBe('Capacity');

    click();

    expect(content.hidden).toBe(false);
    expect(el.querySelector('input')).toBe(field);
    expect(field.value).toBe('typed');
  });

  it('comes back collapsed when it was left collapsed', () => {
    localStorage.setItem('ctfhub.panels', '{"capacity":true}');

    expect(render().content.hidden).toBe(true);
  });
});

describe('PanelSection around content without a heading', () => {
  it('shows its own heading while expanded', () => {
    localStorage.clear();
    const fixture = TestBed.createComponent(PanelSection);
    fixture.componentRef.setInput('key', 'plan');
    fixture.componentRef.setInput('title', 'Suggested plan');
    fixture.componentRef.setInput('untitled', true);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('h2')?.textContent).toBe(
      'Suggested plan',
    );
  });
});
