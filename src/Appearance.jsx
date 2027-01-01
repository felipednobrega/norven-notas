import React, { useState, useEffect } from "react";
import { Moon, Sun, Check } from "lucide-react";

// A marca usa o mesmo desenho do ícone do Nórven, com as cores da interface.
export function Mark({size=38}) {
  return <svg className="nv-mark" width={size} height={size} viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
    <path opacity="0.63" d="M10 50 17 17Q17.4 15 19.5 15H29L22 47.5Q21.5 50 19 50Z"/>
    <path opacity="0.81" d="m35 49 7-32.5q.5-2.5 3-2.5h9l-7 33q-.4 2-2.5 2Z"/>
    <path opacity="1" d="M17.2 16.4Q17.6 15 19.5 15H29l17.8 32.6Q46.4 49 44.5 49H35Z"/>
  </svg>
}
export function Brand() {
  return (
    <div className="elo-brand">
      <Mark/>
      Nórven
    </div>
  );
}
export function useAppearance(toast) {
  const [density,choose]=useState(()=>{
    try{
      const value=window.eloDesktop?.density ?? localStorage.getItem("norven.density")
      if(["compact","expanded"].includes(value))return value
    }catch{}
    return "normal"
  })
  async function setDensity(value){
    choose(value)
    try{
      if(window.eloDesktop?.setDensity)await window.eloDesktop.setDensity(value)
      else localStorage.setItem("norven.density",value)
    }catch{toast("Não foi possível guardar a densidade escolhida.")}
  }
  const [theme, update] = useState(
    () => document.documentElement.dataset.theme || "dark",
  );
  useEffect(() => window.norvenAppearance.subscribe(update), []);
  function setTheme(value) {
    window.norvenAppearance
      .set(value)
      .catch(() =>
        toast(
          "O tema mudou, mas a preferência não pôde ser salva neste aparelho.",
        ),
      );
  }
  const [palette,selectPalette] = useState(() => document.documentElement.dataset.palette);
  useEffect(() => {
    const read = () => selectPalette(document.documentElement.dataset.palette);
    window.addEventListener("norven-palette-change", read);
    return () => window.removeEventListener("norven-palette-change", read);
  }, []);
  function setPalette(value) {
    window.norvenAppearance.setPalette(value).catch(() => toast("Não foi possível salvar a paleta neste aparelho."));
  }
  return { theme, setTheme, density, setDensity, palette, setPalette };
}
export function ThemeToggle({ theme, setTheme }) {
  const dark = theme === "dark";
  const label = dark ? "Usar tema claro" : "Usar tema escuro";
  return (
    <button
      type="button"
      className="elo-theme-toggle"
      title={label}
      aria-label={label}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}
// Miniaturas locais, sem requisições ou imagens das notas reais.
export function AppearanceSettings({theme,setTheme,density,setDensity,palette,setPalette}){
  return <>
    <section className="prefs-appearance">
      <h3>Aparência</h3>
      <p>Escolha como suas notas aparecem neste aparelho.</p>
      <div className="prefs-themes" role="group" aria-label="Tema do aplicativo">
        {[['dark','Escuro',Moon],['light','Claro',Sun]].map(([key,label,Icon])=>
          <button key={key} type="button" data-theme-choice={key}
            aria-pressed={theme===key} onClick={()=>setTheme(key)}>
            <span className="prefs-preview" aria-hidden="true">
              <i/><span><b/><span><i/><i/><i/></span></span>
            </span>
            <span className="prefs-choice"><Icon size={17}/>{label}
              <i>{theme===key&&<Check size={13} strokeWidth={3}/>}</i>
            </span>
          </button>)}
      </div>
      <div className="prefs-palette" role="group" aria-label="Cor de destaque">
        <strong>Cor de destaque</strong>
        {[["yellow","Amarelo"],["lilac","Lilás"],["blue","Azul"]].map(([key,label])=>
          <button type="button" key={key} data-palette-choice={key} aria-pressed={palette===key}
            onClick={()=>setPalette(key)}>
            <i aria-hidden="true">{palette===key&&<Check size={14} strokeWidth={3}/>}</i>
            {label}
          </button>)}
      </div>
    </section>
    <label className="nv-density">
      <span>Densidade das notas</span>
      <select aria-label="Densidade das notas" value={density} onChange={e=>setDensity(e.target.value)}>
        <option value="compact">Compacta</option>
        <option value="normal">Normal</option>
        <option value="expanded">Expandida</option>
      </select>
      <small>{{compact:'Mais notas na tela, com menos texto.',normal:'Equilíbrio entre espaço e conteúdo.',expanded:'Mais linhas de texto em cada cartão.'}[density]}</small>
    </label>
  </>
}
