const NEW_INTERFACE = /^\/new(\/[a-z/]*)?$/;

/** Destino depois do login: só caminhos da interface nova; o resto cai no padrão. */
export function afterLogin(next: string | null | undefined) {
  return next && NEW_INTERFACE.test(next) ? next : "/dashboard";
}
