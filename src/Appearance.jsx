import React, { useState, useEffect } from "react";
import { Moon, Sun, Check } from "lucide-react";

export function Brand() {
  return (
    <div className="elo-brand">
      <img src="/norven.svg" width="38" height="38" alt="" />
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
  return { theme, setTheme, density, setDensity };
}
export function ThemeToggle({ theme, setTheme }) {
  const dark = theme === "dark";
  const label = dark ? "Usar tema claro" : "Usar tema preto";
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
export function AppearanceSettings({ theme, setTheme, density, setDensity }) {
  return (
    <>
    <section className="theme-settings" aria-labelledby="appearance-title">
      <h3 id="appearance-title">Aparência</h3>
      <div
        className="theme-choices"
        role="group"
        aria-label="Tema do aplicativo"
      >
        {[
          ["dark", "Preto", Moon],
          ["light", "Claro", Sun],
        ].map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            className="theme-choice"
            data-theme-choice={id}
            aria-pressed={theme === id}
            onClick={() => setTheme(id)}
          >
            <Icon size={18} />
            {label}
            {theme === id && <Check size={17} />}
          </button>
        ))}
      </div>
    </section>
    <label className="nv-density">
      <span>Densidade das notas</span>
      <select value={density} onChange={e=>setDensity(e.target.value)}>
        <option value="compact">Compacta</option>
        <option value="normal">Normal</option>
        <option value="expanded">Expandida</option>
      </select>
    </label>
    </>
  );
}
