import React from "react";

// A single local asset for every employer avoids disclosing which jobs people read.
const icons = import.meta.glob("./employers/*.png", { eager: true, query: "?inline", import: "default" });

export default function EmployerLogo({ company, children }) {
  const icon = icons["./employers/" + company.trim().toLowerCase() + ".png"];
  return icon ? <span className="mark employer-icon" aria-hidden="true"><img src={icon} alt="" /></span> : children;
}
