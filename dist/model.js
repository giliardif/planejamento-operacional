(function(root) {
  'use strict';
  function simulate(data, config) {
    const growth = Number(config.growth), efficiency = Number(config.efficiency);
    if (!Number.isFinite(growth) || growth < -100 || growth > 200 ||
        !Number.isFinite(efficiency) || efficiency < 1 || efficiency > 100 ||
        !Array.isArray(config.people) || config.people.length !== data.stages.length ||
        config.people.some(n => !Number.isInteger(n) || n < 0 || n > 200)) {
      throw new Error('Parâmetros fora do intervalo permitido.');
    }
    const arrivals = data.arrivals.map(n => Number.isInteger(growth) ? Math.floor((n * (100 + growth) + 50) / 100) : Math.round(n * (1 + growth / 100)));
    const capacities = data.stages.map((s,i) => Math.floor(config.people[i] * s.rate * efficiency / 100));
    const capacity = Math.min(...capacities);
    let backlog = data.initial_backlog, shipped = 0;
    const rows = arrivals.map((demand,i) => {
      const available = backlog + demand;
      const done = Math.min(available, capacity);
      backlog = available - done; shipped += done;
      return {hour: 10+i, demand, available, shipped: done, backlog, capacity};
    });
    const total = data.initial_backlog + arrivals.reduce((a,b)=>a+b,0);
    // Cada sufixo precisa caber na capacidade que resta até o corte.
    // Esta condição evita recomendar uma equipe que só atende a média diária.
    let requiredRate = total / arrivals.length;
    for (let i=1; i<arrivals.length; i++) {
      requiredRate = Math.max(requiredRate, arrivals.slice(i).reduce((a,b)=>a+b,0)/(arrivals.length-i));
    }
    const requiredPeople = data.stages.map(s=>Number.isInteger(efficiency) ? Math.ceil(Math.ceil(requiredRate)*100/(s.rate*efficiency)) : Math.ceil(Math.ceil(requiredRate)/(s.rate*efficiency/100)));
    return {rows, capacities, capacity, backlog, shipped, total,
      coverage: total ? shipped / total * 100 : null,
      utilization: capacity ? total/(capacity*arrivals.length)*100 : null,
      bottleneck: data.stages[capacities.indexOf(capacity)].name,
      requiredPeople, requiredRate: Math.ceil(requiredRate),
      extra: requiredPeople.reduce((sum,n,i)=>sum+Math.max(0,n-config.people[i]),0)};
  }
  if (typeof module !== 'undefined') module.exports = {simulate};
  else root.PlanningModel = {simulate};
})(typeof window !== 'undefined' ? window : globalThis);
