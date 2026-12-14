# Bem-estar e PSE — consulta esportiva

- Rota diária: /fisiologia/bem-estar. Abas de pré, pós/PSE e dor localizada.
- Fichas: /fisiologia/atletas/[id] e /futebol/atletas/[id].
- Fonte: formulário CRAC sincronizado pelo serviço existente; os campos permanecem em suas escalas originais.
- Pré: fadiga, qualidade do sono, dor muscular geral, estresse e humor (1 a 5, 5 favorável); as legendas são as do questionário. Hidratação: cor de urina de 1 a 8. Dor localizada: Sim/Não e pontos informados; não há intensidade no formulário atual.
- Pós: PSE de 0 a 10, minutos e carga interna (PSE × tempo da sessão). Ausência de resposta não é zero.
- Permissão sau.saude/bem_estar_ver: visualização das respostas esportivas e abas para todos os seis perfis que já consultam fisiologia (administrador, presidência, executivo, comissão, saúde e fisiologia).
- Permissão sau.saude/bem_estar: registro manual e sintomas clínicos de formulários legados. Não ampliada. Importação continua com a permissão importar; prontuário e dados de recuperação clínica mantêm suas guardas.
- O escopo de equipes e o ID do atleta não mudaram. Perfis que não consultam fisiologia não recebem acesso.
- Não há migração, alteração da fonte ou regravação de respostas nesta revisão.
- Testes automatizados: cards-bem-estar, bem-estar-consulta, formulario-crac, fisiologia-foto e fisiologia.db (banco local quando configurado).
