// Applies the same @nestjs/swagger compiler plugin `nest build` uses (see
// nest-cli.json), so the e2e suite checks the schemas the API really serves.
const transformer = require('@nestjs/swagger/plugin');
const options = require('../../nest-cli.json').compilerOptions.plugins[0]
  .options;

module.exports.name = 'nestjs-swagger-transformer';
module.exports.version = 1;
module.exports.factory = (compiler) =>
  transformer.before(options, compiler.program);
