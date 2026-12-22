import {Component, EventEmitter, OnInit, Output} from '@angular/core';
import {GeneratorOptions, Strength, toVaultError, VaultApi} from "../vault.api";
import {VaultService} from "../vault.service";
import {PasswordChar, splitChars} from "../vault.util";
import {TranslationKey} from "../../../share/i18n";

type ToggleKey = 'uppercase' | 'lowercase' | 'digits' | 'symbols' | 'exclude_ambiguous';

@Component({
  selector: 'vault-generator',
  templateUrl: 'generator.component.html',
  styleUrls: ['./generator.component.scss']
})
export class VaultGeneratorComponent implements OnInit {

  @Output() use = new EventEmitter<string>();

  public password = '';
  public chars: PasswordChar[] = [];
  public strength: Strength | null = null;
  public error = '';

  public readonly toggles: { key: ToggleKey, label?: string, labelKey?: TranslationKey }[] = [
    {key: 'uppercase', label: 'A-Z'},
    {key: 'lowercase', label: 'a-z'},
    {key: 'digits', label: '0-9'},
    {key: 'symbols', label: '!@#'},
    {key: 'exclude_ambiguous', labelKey: 'vault.generator.excludeAmbiguous'},
  ];

  private sequence = 0;

  constructor(public vault: VaultService) {
  }

  get options(): GeneratorOptions {
    return this.vault.generatorOptions;
  }

  ngOnInit() {
    this.generate();
  }

  toggle(key: ToggleKey) {
    this.options[key] = !this.options[key];
    this.generate();
  }

  setLength(value: string) {
    this.options.length = Number(value);
    this.generate();
  }

  async generate() {
    const sequence = ++this.sequence;
    try {
      const result = await VaultApi.generatePassword(this.options);
      if (sequence !== this.sequence) {
        return;
      }
      this.password = result.password;
      this.chars = splitChars(result.password);
      this.strength = result.strength;
      this.error = '';
    } catch (err) {
      if (sequence === this.sequence) {
        this.password = '';
        this.chars = [];
        this.strength = null;
        this.error = toVaultError(err).message;
      }
    }
  }
}
