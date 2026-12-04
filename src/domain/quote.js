// Cálculo independiente de la UI y de la tecnología de almacenamiento.
export function calculateQuote(input,config){
  const pos=v=>Math.max(0,Number(v)||0);
  const plates=Math.max(1,Math.round(pos(input.plates))),pieces=Math.max(1,Math.round(pos(input.pieces)));
  const grams=pos(input.grams)*pos(input.factor)+(input.advanced?pos(input.supports)+pos(input.purge):0);
  const base=grams*pos(config.filament)/1000+pos(input.hours)*(pos(config.electricity)+pos(config.wear))
    +plates*pos(config.prep)+pos(config.laborrate)*pos(config.activehours)
    +(input.advanced?pos(input.modeling)+pos(input.packaging):0);
  const cost=base*(1+pos(config.reserve)/100),unit=cost/pieces,margin=Math.min(95,pos(config.margin))/100,sale=unit/(1-margin);
  return {grams,plates,pieces,cost,unit,sale,profit:sale-unit};
}
