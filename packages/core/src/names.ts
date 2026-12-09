import type { Rng } from './rng';

/** Nomes curtos e humanos para bots. Sem números, sem "AdjetivoAnimal". */
export const NAMES = [
  'Ana', 'Bruno', 'Clara', 'Davi', 'Elisa', 'Fábio', 'Gabi', 'Hugo', 'Iara', 'João', 'Kátia', 'Léo', 'Marta', 'Nina', 'Otávio', 'Paula',
  'Rui', 'Sara', 'Tomás', 'Úrsula', 'Vera', 'Wagner', 'Yara', 'Zeca', 'Alice', 'Beto', 'Caio', 'Dora', 'Edu', 'Flora', 'Gil', 'Helena',
  'Ivo', 'Júlia', 'Lia', 'Mauro', 'Nara', 'Olga', 'Pedro', 'Rita', 'Sílvio', 'Teresa', 'Vítor', 'Zélia', 'Aurora', 'Bento', 'Cecília',
  'Dante', 'Ester', 'Félix', 'Glória', 'Heitor', 'Inês', 'Jorge', 'Laura', 'Miguel', 'Noé', 'Odete', 'Raul', 'Sônia', 'Tito', 'Valter',
  'Amélia', 'Benício', 'Célia', 'Diego', 'Eva', 'Fernanda', 'Gustavo', 'Heloísa', 'Irene', 'Jair', 'Lúcia', 'Marcos', 'Neusa', 'Orlando',
  'Pietra', 'Renato', 'Samuel', 'Tânia', 'Vicente', 'Zoe', 'Artur', 'Bia', 'César', 'Denise', 'Enzo', 'Fátima', 'Guilherme', 'Hélio',
  'Isabel', 'Joana', 'Lucas', 'Mônica', 'Nelson', 'Pilar', 'Rosa', 'Simone', 'Túlio', 'Vânia', 'Xavier', 'Alba', 'Breno', 'Cida', 'Dalva',
  'Emílio', 'Francisco', 'Graça', 'Hilda', 'Jonas', 'Lara', 'Matias', 'Nuno', 'Rafael', 'Selma', 'Tiago', 'Valéria',
];

/** Escolhe um nome ainda não usado; se acabarem, acrescenta uma inicial ("Ana B."). */
export function pickName(rng: Rng, used: Set<string>): string {
  const free = NAMES.filter((n) => !used.has(n));
  let name: string;
  if (free.length) name = free[rng.int(free.length)];
  else {
    const letters = 'ABCDEFGHIJLMNOPRSTV';
    do name = `${NAMES[rng.int(NAMES.length)]} ${letters[rng.int(letters.length)]}.`; while (used.has(name));
  }
  used.add(name);
  return name;
}
