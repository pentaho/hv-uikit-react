export type UserRole = "Admin" | "Editor" | "Viewer";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: "Active" | "Inactive";
}

const names = [
  "Ana Costa",
  "Bruno Lima",
  "Carla Mendes",
  "Diana Rocha",
  "Eduardo Pires",
  "Filipa Santos",
  "Gonçalo Reis",
  "Helena Duarte",
  "Inês Ferreira",
  "João Martins",
  "Leonor Alves",
  "Miguel Sousa",
  "Nuno Carvalho",
  "Olga Ribeiro",
  "Pedro Gomes",
  "Rita Lopes",
  "Sofia Marques",
  "Tiago Nunes",
];

const roles: UserRole[] = ["Admin", "Editor", "Viewer", "Viewer", "Editor"];

export const makeUsers = (): User[] =>
  names.map((name, index) => ({
    id: `u${index + 1}`,
    name,
    email: `${name.split(" ")[0].toLowerCase()}@example.com`,
    role: roles[index % roles.length],
    status: index % 7 === 6 ? "Inactive" : "Active",
  }));

export const userRoles: UserRole[] = ["Admin", "Editor", "Viewer"];
