<!-- My record against each member, the ones I have met most first. Weeks we both counted decide it. A tap opens them. -->
<script lang="ts">
  import {hub, memberById} from '../../../app/hub.svelte.ts';
  import {navigator} from '../../../app/navigation.ts';
  import Face from '../Face.svelte';
  import Icon from '../Icon.svelte';
  import {recordWords} from '../figures.ts';

  const rivals = $derived(
    (hub.headToHead ?? [])
      .filter((one) => one.memberId === hub.memberId)
      .flatMap((record) => {
        const member = memberById(record.opponentId);
        const weeks = record.wins + record.losses + record.ties;
        return member && weeks ? [{member, record, weeks, lead: record.wins - record.losses}] : [];
      })
      .sort((a, b) => b.weeks - a.weeks || b.lead - a.lead || a.member.username.localeCompare(b.member.username)),
  );
</script>

{#if rivals.length}
  <ul>
    {#each rivals as { member, record, lead } (member.id)}
      <li>
        <button onclick={() => navigator.push({screen: 'member', memberId: member.id})}>
          <Face memberId={member.id} size="small" />
          <span class="name">{member.username}</span>
          <span class={['lead', lead > 0 && 'ahead']}>
            {lead > 0 ? 'You lead' : lead < 0 ? 'You trail' : 'Even'}
          </span>
          <strong>{recordWords(record)}</strong>
          <Icon name="chevron" />
        </button>
      </li>
    {/each}
  </ul>
{:else}
  <p>Your record against each member starts with the first week you both count.</p>
{/if}

<style>
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  button {
    display: grid;
    grid-template-columns: auto 1fr auto 52px 16px;
    align-items: center;
    gap: var(--space-2);
    width: 100%;
    min-height: 50px;
    padding: 0 var(--space-1);
    border: 0;
    background: none;
    box-shadow: var(--shadow-groove);
    text-align: left;
    transition: background-color var(--duration-fast) var(--ease-out);
  }
  button:active {
    background: var(--color-surface);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font: var(--font-team);
    line-height: 1.3;
  }
  .lead,
  p {
    font: var(--font-caption);
    color: var(--color-text-muted);
  }
  .ahead {
    color: var(--color-success);
  }
  strong {
    text-align: right;
    font: var(--font-ticket-row);
    font-stretch: var(--width-figure);
  }
  button :global(.icon) {
    width: 16px;
    height: 16px;
    color: var(--color-text-faint);
  }
</style>
