/* view-transition-names shared between screens: the same name on both ends of a push morphs one into the other. One
   function per pairing, so both ends always agree. */
export const ideaTitleTransitionName = (ideaId: string) => 'idea-title-' + ideaId.replace(/[^\w-]/g, '');
