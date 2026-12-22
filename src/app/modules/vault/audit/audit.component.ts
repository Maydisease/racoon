import {Component, OnInit} from '@angular/core';
import {AuditEntry, AuditReport, VaultApi} from "../vault.api";
import {VaultService} from "../vault.service";
import {avatarColor, avatarInitial} from "../vault.util";
import {TranslationKey} from "../../../share/i18n";

const SCORE_LABEL_KEYS: readonly TranslationKey[] = [
  'vault.strength.veryWeak',
  'vault.strength.weak',
  'vault.strength.fair',
  'vault.strength.strong',
  'vault.strength.veryStrong',
];

@Component({
  selector: 'vault-audit',
  templateUrl: 'audit.component.html',
  styleUrls: ['./audit.component.scss']
})
export class VaultAuditComponent implements OnInit {

  public report: AuditReport | null = null;
  public loading = true;

  protected readonly avatarColor = avatarColor;
  protected readonly avatarInitial = avatarInitial;

  constructor(public vault: VaultService) {
  }

  get reusedCount(): number {
    return this.report?.reused.reduce((total, group) => total + group.length, 0) ?? 0;
  }

  get issueCount(): number {
    return (this.report?.weak.length ?? 0) + this.reusedCount + (this.report?.old.length ?? 0);
  }

  ngOnInit() {
    this.run();
  }

  async run() {
    this.loading = true;
    try {
      this.report = await VaultApi.audit();
    } catch (err) {
      this.vault.fail(err);
    } finally {
      this.loading = false;
    }
  }

  scoreLabelKey(entry: AuditEntry): TranslationKey | '' {
    return SCORE_LABEL_KEYS[entry.score] ?? '';
  }
}
