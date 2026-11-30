import { MigrationInterface, QueryRunner } from 'typeorm';

export class HashApiKeySecrets1796032274000 implements MigrationInterface {
  name = 'HashApiKeySecrets1796032274000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "api_key" RENAME COLUMN "secret" TO "secretHash"');
    await queryRunner.query(
      'ALTER INDEX "public"."IDX_6eecb2200c16b5e6610fe33942" RENAME TO "IDX_b783aca587d2cfb4c54f2bb321"'
    );
    // must match `hashSecret`, so that keys issued before this migration keep working
    await queryRunner.query(
      'UPDATE "api_key" SET "secretHash" = encode(sha256(convert_to("secretHash", \'UTF8\')), \'hex\')'
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // secrets can't be recovered from their hashes, and the previous schema would accept a hash as a key
    await queryRunner.query('DELETE FROM "api_key"');
    await queryRunner.query(
      'ALTER INDEX "public"."IDX_b783aca587d2cfb4c54f2bb321" RENAME TO "IDX_6eecb2200c16b5e6610fe33942"'
    );
    await queryRunner.query('ALTER TABLE "api_key" RENAME COLUMN "secretHash" TO "secret"');
  }
}
