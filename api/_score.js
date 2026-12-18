export function routeScore(distanceKm, steps){
    let cost=distanceKm;
    for(const step of steps||[]){
      const m=step.maneuver;
      if(m?.modifier==='uturn')cost+=.30;
      else if(['turn','fork','end of road'].includes(m?.type)){
        cost+=.018;
        if(step.distance<65)cost+=.035;
        if(/^(kiệt|hẻm|ngõ|ngách)\s/i.test(step.name||''))cost+=.06;
      }
    }
    return cost;
  }
